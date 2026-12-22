<?php

namespace App\Services;

use App\Models\Position;
use App\Models\Trade;
use App\Models\User;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class Trading
{
    public function __construct(private MarketData $market) {}

    public function execute(User $user, array $order): Trade
    {
        $quantity = $order['quantity'];
        if (bccomp($quantity, '0', 12) <= 0) {
            $this->reject('Введите количество больше нуля.');
        }

        $existing = $this->existing($user->id, $order);
        if ($existing) {
            return $existing;
        }

        $asset = $this->market->coin($order['coin']);
        $timestamp = is_string($asset['updatedAt']) ? strtotime($asset['updatedAt']) : false;
        abort_unless($timestamp !== false && $timestamp >= now()->subMinutes(5)->timestamp &&
            $timestamp <= now()->addMinute()->timestamp && is_numeric($asset['price']) && $asset['price'] > 0,
            503, 'Свежая котировка недоступна. Попробуйте позже.');
        $price = $this->decimalPrice($asset['price']);
        $total = bcround(bcmul($quantity, $price, 26), 2);

        if (bccomp($total, '0', 2) <= 0) {
            $this->reject('Минимальная сумма сделки — 0,01 USD.');
        }

        return DB::transaction(function () use ($user, $order, $asset, $quantity, $price, $total, $timestamp): Trade {
            $account = User::lockForUpdate()->findOrFail($user->id);
            $existing = $this->existing($account->id, $order);
            if ($existing) {
                return $existing;
            }

            abort_if($timestamp < CarbonImmutable::now()->subMinutes(5)->timestamp, 503, 'Котировка устарела. Повторите сделку.');

            $position = Position::where('user_id', $account->id)->where('coin_id', $asset['id'])->lockForUpdate()->first();
            $position ??= new Position([
                'user_id' => $account->id, 'coin_id' => $asset['id'], 'name' => $asset['name'],
                'symbol' => $asset['symbol'], 'quantity' => '0', 'cost_basis' => '0',
            ]);
            $realized = null;

            if ($order['side'] === 'buy') {
                if (bccomp($account->balance, $total, 2) < 0) {
                    $this->reject('На виртуальном балансе недостаточно средств.');
                }
                $account->balance = bcsub($account->balance, $total, 2);
                $position->quantity = bcadd($position->quantity, $quantity, 12);
                $position->cost_basis = bcadd($position->cost_basis, $total, 2);
            } else {
                if (bccomp($position->quantity, $quantity, 12) < 0) {
                    $this->reject('В портфеле недостаточно монет.');
                }
                $allocated = bcround(bcdiv(bcmul($position->cost_basis, $quantity, 14), $position->quantity, 8), 2);
                $position->quantity = bcsub($position->quantity, $quantity, 12);
                $position->cost_basis = bcsub($position->cost_basis, $allocated, 2);
                $account->balance = bcadd($account->balance, $total, 2);
                $realized = bcsub($total, $allocated, 2);
            }

            $position->save();
            $account->save();

            return Trade::create([
                'user_id' => $account->id, 'request_key' => $order['requestId'], 'coin_id' => $asset['id'],
                'symbol' => $asset['symbol'], 'side' => $order['side'], 'quantity' => $quantity,
                'price' => $price, 'total' => $total, 'realized_pnl' => $realized, 'balance_after' => $account->balance,
            ]);
        });
    }

    public function history(User $user): array
    {
        $trades = Trade::where('user_id', $user->id);

        return [
            'positions' => $this->openPositions($user)->orderBy('coin_id')->get()->map->details(),
            'trades' => (clone $trades)->latest()->orderByDesc('id')->limit(100)->get(),
            'realizedPnl' => bcadd('0', (string) $trades->sum('realized_pnl'), 2),
        ];
    }

    public function valuation(User $user): array
    {
        $positions = $this->openPositions($user)->get();
        $prices = $this->market->prices($positions->pluck('coin_id')->all());
        $sum = '0.00';
        $complete = true;
        $results = [];

        foreach ($positions as $position) {
            $price = $prices[$position->coin_id] ?? null;
            if ($price === null) {
                $complete = false;

                continue;
            }

            $value = bcround(bcmul($position->quantity, $this->decimalPrice($price), 26), 2);
            $pnl = bcsub($value, $position->cost_basis, 2);
            $sum = bcadd($sum, $pnl, 2);
            $results[$position->coin_id] = ['value' => $value, 'unrealizedPnl' => $pnl];
        }

        return ['positions' => (object) $results, 'unrealizedPnl' => $complete ? $sum : null];
    }

    private function openPositions(User $user): Builder
    {
        return Position::where('user_id', $user->id)->where('quantity', '>', 0);
    }

    private function existing(int $userId, array $order): ?Trade
    {
        $trade = Trade::where('user_id', $userId)->where('request_key', $order['requestId'])->first();

        abort_if($trade && ($trade->side !== $order['side'] || $trade->coin_id !== $order['coin'] ||
            bccomp($trade->quantity, $order['quantity'], 12) !== 0), 409, 'Запрос уже связан с другой сделкой.');

        return $trade;
    }

    private function decimalPrice(int|float|string $price): string
    {
        return (string) BigDecimal::of((string) $price)->toScale(14, RoundingMode::HalfUp);
    }

    private function reject(string $message): never
    {
        throw ValidationException::withMessages(['quantity' => $message]);
    }
}

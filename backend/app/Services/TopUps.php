<?php

namespace App\Services;

use App\Models\TopUp;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class TopUps
{
    public function __construct(private YooKassa $gateway) {}

    public function create(User $user, int $package, string $requestKey): TopUp
    {
        $payment = TopUp::firstOrCreate(
            ['user_id' => $user->id, 'request_key' => $requestKey],
            ['package' => $package, 'status' => 'creating', 'simulation' => (bool) config('services.yookassa.demo')],
        );
        abort_if($payment->package !== $package, 409, 'Этот запрос уже связан с другим пакетом.');

        if ($payment->status !== 'creating') {
            return $payment;
        }

        if ($payment->simulation) {
            abort_unless(config('services.yookassa.demo'), 409, 'Режим демонстрационной оплаты отключён.');
            $payment->update(['status' => 'pending', 'confirmation_url' => '/checkout/'.$payment->id]);

            return $payment;
        }

        $provider = $this->gateway->create($payment);
        $this->verify($payment, $provider);
        $url = $provider['confirmation']['confirmation_url'] ?? null;
        $host = is_string($url) ? parse_url($url, PHP_URL_HOST) : null;
        abort_unless(is_string($host) && parse_url($url, PHP_URL_SCHEME) === 'https' &&
            preg_match('/(^|\.)(yoomoney\.ru|yookassa\.ru)$/D', $host), 502, 'ЮKassa не вернула ссылку для тестовой оплаты.');

        return DB::transaction(function () use ($payment, $provider, $url): TopUp {
            $current = TopUp::lockForUpdate()->findOrFail($payment->id);
            if ($current->status === 'creating') {
                $current->update(['provider_id' => $provider['id'], 'confirmation_url' => $url, 'status' => 'pending']);
            }

            return $current;
        });
    }

    public function check(TopUp $payment): TopUp
    {
        if ($payment->simulation || ! $payment->provider_id || in_array($payment->status, ['succeeded', 'canceled'], true)) {
            return $payment;
        }

        $provider = $this->gateway->status($payment->provider_id);
        $this->verify($payment, $provider);

        return match ($provider['status'] ?? null) {
            'succeeded' => $this->settle($payment, true),
            'canceled' => $this->settle($payment, false),
            default => $payment,
        };
    }

    public function simulate(TopUp $payment, bool $success): TopUp
    {
        abort_unless(config('services.yookassa.demo') && $payment->simulation, 404);

        return $this->settle($payment, $success);
    }

    private function verify(TopUp $payment, array $response): void
    {
        $provider = $response['id'] ?? null;
        abort_unless(
            ($response['test'] ?? null) === true &&
            ($response['amount']['value'] ?? null) === $payment->package.'.00' &&
            ($response['amount']['currency'] ?? null) === 'RUB' &&
            is_string($provider) && $provider !== '' &&
            ($payment->provider_id === null || $payment->provider_id === $provider) &&
            (($response['status'] ?? null) !== 'succeeded' || ($response['paid'] ?? null) === true),
            502,
            'Ответ ЮKassa не совпадает с параметрами тестового платежа.',
        );
    }

    private function settle(TopUp $payment, bool $success): TopUp
    {
        return DB::transaction(function () use ($payment, $success): TopUp {
            $user = User::lockForUpdate()->findOrFail($payment->user_id);
            $row = TopUp::lockForUpdate()->findOrFail($payment->id);

            if ($row->status !== 'pending' || $row->credited_at !== null) {
                return $row;
            }

            if ($success) {
                $user->balance = bcadd($user->balance, (string) $row->package, 2);
                $user->save();
                $row->update(['status' => 'succeeded', 'credited_at' => now()]);
            } else {
                $row->update(['status' => 'canceled']);
            }

            return $row;
        });
    }
}

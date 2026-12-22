<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class TradeTest extends TestCase
{
    use RefreshDatabase;

    private const QUOTE = 'https://api.coingecko.com/api/v3/coins/bitcoin*';

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.market_demo' => false]);
        Http::preventStrayRequests();
    }

    private function asset(int $price, bool $stale = false): array
    {
        return [
            'id' => 'bitcoin', 'name' => 'Bitcoin', 'symbol' => 'btc', 'market_cap_rank' => 1,
            'last_updated' => ($stale ? now()->subMinutes(20) : now())->toIso8601String(),
            'market_data' => ['current_price' => ['usd' => $price]],
        ];
    }

    private function funded(): User
    {
        $user = User::factory()->create();
        $user->balance = '1000.00';
        $user->save();

        return $user;
    }

    private function order(string $side, string $quantity, ?string $request = null): array
    {
        return ['coin' => 'bitcoin', 'side' => $side, 'quantity' => $quantity, 'requestId' => $request ?? (string) Str::uuid()];
    }

    public function test_fractional_trades_track_weighted_cost_and_realized_profit(): void
    {
        Http::fake([
            self::QUOTE => Http::sequence()->push($this->asset(100))->push($this->asset(200))->push($this->asset(250)),
            'api.coingecko.com/api/v3/coins/markets*' => Http::response([['id' => 'bitcoin', 'current_price' => 250]]),
        ]);
        $user = $this->funded();
        $this->actingAs($user);

        $this->postJson('/api/trades', $this->order('buy', '0.5'))->assertCreated()->assertJsonPath('balance', '950.00');
        Cache::forget('gecko:coin:bitcoin');
        $this->postJson('/api/trades', $this->order('buy', '0.5'))->assertCreated()->assertJsonPath('balance', '850.00');
        Cache::forget('gecko:coin:bitcoin');
        $this->postJson('/api/trades', $this->order('sell', '0.4'))->assertCreated()
            ->assertJsonPath('trade.realized_pnl', '40.00')->assertJsonPath('balance', '950.00');
        $this->getJson('/api/profile')->assertOk()
            ->assertJsonPath('realizedPnl', '40.00')
            ->assertJsonPath('positions.0.quantity', '0.600000000000')
            ->assertJsonPath('positions.0.cost_basis', '90.00')
            ->assertJsonCount(3, 'trades');
        $this->getJson('/api/portfolio/valuation')->assertOk()
            ->assertJsonPath('positions.bitcoin.value', '150.00')
            ->assertJsonPath('positions.bitcoin.unrealizedPnl', '60.00')
            ->assertJsonPath('unrealizedPnl', '60.00');
    }

    public function test_duplicate_order_is_reused_and_cannot_debit_twice(): void
    {
        Http::fake([self::QUOTE => Http::response($this->asset(100))]);
        $this->actingAs($this->funded());
        $order = $this->order('buy', '1');
        $result = $this->postJson('/api/trades', $order)->assertCreated();
        $this->postJson('/api/trades', $order)->assertCreated()->assertJsonPath('trade.id', $result->json('trade.id'))
            ->assertJsonPath('balance', '900.00');
        $this->postJson('/api/trades', array_replace($order, ['quantity' => '2']))->assertConflict();
        $this->assertDatabaseCount('trades', 1);
    }

    public function test_invalid_orders_and_stale_quotes_leave_balance_and_positions_intact(): void
    {
        Http::fake([self::QUOTE => Http::sequence()->push($this->asset(200))->push($this->asset(200, true))]);
        $this->postJson('/api/trades', $this->order('buy', '1'))->assertUnauthorized();
        $this->actingAs($this->funded());
        $this->postJson('/api/trades', $this->order('buy', '6'))->assertUnprocessable();
        $this->postJson('/api/trades', $this->order('sell', '1'))->assertUnprocessable();
        $this->postJson('/api/trades', $this->order('buy', '0.000000000001'))->assertUnprocessable();
        Cache::forget('gecko:coin:bitcoin');
        $this->postJson('/api/trades', $this->order('buy', '1'))->assertServiceUnavailable();
        $this->getJson('/api/profile')->assertJsonPath('balance', '1000.00')->assertJsonCount(0, 'positions');
        $this->assertDatabaseCount('trades', 0);
    }
}

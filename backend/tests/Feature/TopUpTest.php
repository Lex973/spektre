<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class TopUpTest extends TestCase
{
    use RefreshDatabase;

    private const API = 'https://api.yookassa.ru/v3/payments';

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.yookassa' => [
            'shop_id' => 'fake-shop', 'secret' => 'test-key', 'demo' => false,
        ]]);
        Http::preventStrayRequests();
    }

    private function providerPayment(string $status = 'pending', string $amount = '1000.00', bool $test = true): array
    {
        return [
            'id' => 'sandbox-payment-id', 'status' => $status, 'paid' => $status === 'succeeded', 'test' => $test,
            'amount' => ['value' => $amount, 'currency' => 'RUB'],
            'confirmation' => ['confirmation_url' => 'https://yoomoney.ru/pay/test-checkout'],
        ];
    }

    private function startPayment(): string
    {
        return $this->postJson('/api/topups', ['package' => 1000, 'requestId' => (string) Str::uuid()])
            ->assertCreated()->assertJsonPath('confirmationUrl', 'https://yoomoney.ru/pay/test-checkout')
            ->json('id');
    }

    public function test_create_enforces_packages_and_reuses_the_same_checkout(): void
    {
        Http::fake([self::API => Http::response($this->providerPayment())]);
        $this->actingAs(User::factory()->create());
        $requestId = (string) Str::uuid();
        $this->postJson('/api/topups', ['package' => 1500, 'requestId' => $requestId])->assertUnprocessable();
        $first = $this->postJson('/api/topups', ['package' => 1000, 'requestId' => $requestId])->assertCreated();
        $this->postJson('/api/topups', ['package' => 1000, 'requestId' => $requestId])->assertCreated()
            ->assertJsonPath('id', $first->json('id'));
        Http::assertSentCount(1);
        Http::assertSent(fn ($request) => $request->hasHeader('Idempotence-Key') &&
            $request['amount']['value'] === '1000.00' && $request['amount']['currency'] === 'RUB');
    }

    public function test_success_is_credited_once_across_callback_and_manual_check(): void
    {
        Http::fake([
            self::API => Http::response($this->providerPayment()),
            self::API.'/*' => Http::response($this->providerPayment('succeeded')),
        ]);
        $this->actingAs(User::factory()->create());
        $id = $this->startPayment();
        $this->postJson('/api/yookassa/webhook', ['event' => 'payment.succeeded', 'object' => ['id' => 'sandbox-payment-id']])->assertOk();
        $this->postJson("/api/topups/$id/check")->assertOk()->assertJsonPath('status', 'succeeded');
        $this->postJson('/api/yookassa/webhook', ['event' => 'payment.succeeded', 'object' => ['id' => 'sandbox-payment-id']])->assertOk();
        $this->getJson('/api/profile')->assertOk()->assertJsonPath('balance', '1000.00')
            ->assertJsonCount(1, 'topups')->assertJsonPath('topups.0.status', 'succeeded');
    }

    public function test_mismatched_non_test_and_foreign_payments_do_not_credit_accounts(): void
    {
        Http::fake([
            self::API => Http::response($this->providerPayment()),
            self::API.'/*' => Http::sequence()
                ->push($this->providerPayment('succeeded', '5000.00'))
                ->push($this->providerPayment('succeeded', '1000.00', false))
                ->push($this->providerPayment('canceled')),
        ]);
        $owner = User::factory()->create();
        $this->actingAs($owner);
        $id = $this->startPayment();
        $this->actingAs(User::factory()->create())->postJson("/api/topups/$id/check")->assertNotFound();
        $this->actingAs($owner)->postJson("/api/topups/$id/check")->assertStatus(502);
        $this->postJson("/api/topups/$id/check")->assertStatus(502);
        $this->postJson("/api/topups/$id/check")->assertOk()->assertJsonPath('status', 'canceled');
        $this->getJson('/api/profile')->assertJsonPath('balance', '0.00');
    }

    public function test_favorites_are_private_and_can_be_removed(): void
    {
        config(['services.market_demo' => true]);
        $this->putJson('/api/favorites/bitcoin')->assertUnauthorized();
        $owner = User::factory()->create();
        $this->actingAs($owner)->putJson('/api/favorites/bitcoin')->assertOk();
        $this->putJson('/api/favorites/bitcoin')->assertOk();
        $this->getJson('/api/favorites')->assertJsonCount(1, 'favorites')->assertJsonPath('favorites.0.coin_id', 'bitcoin');
        $this->actingAs(User::factory()->create())->getJson('/api/favorites')->assertJsonCount(0, 'favorites');
        $this->actingAs($owner)->deleteJson('/api/favorites/bitcoin')->assertNoContent();
        $this->getJson('/api/favorites')->assertJsonCount(0, 'favorites');
    }
}

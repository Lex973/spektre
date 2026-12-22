<?php

namespace App\Services;

use App\Models\TopUp;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

class YooKassa
{
    private const API = 'https://api.yookassa.ru/v3/payments';

    public function create(TopUp $payment): array
    {
        return $this->request(fn (PendingRequest $client) => $client
            ->withHeader('Idempotence-Key', $payment->id)
            ->post(self::API, [
                'amount' => ['value' => $payment->package.'.00', 'currency' => 'RUB'],
                'capture' => true,
                'payment_method_data' => ['type' => 'bank_card'],
                'confirmation' => [
                    'type' => 'redirect',
                    'return_url' => rtrim(config('app.url'), '/').'/profile?payment='.$payment->id,
                ],
                'description' => 'Тестовое пополнение учебного портфеля',
                'metadata' => ['topup_id' => $payment->id],
            ]));
    }

    public function status(string $id): array
    {
        return $this->request(fn (PendingRequest $client) => $client->get(self::API.'/'.rawurlencode($id)));
    }

    private function request(callable $send): array
    {
        $shop = config('services.yookassa.shop_id');
        $secret = config('services.yookassa.secret');
        abort_unless($shop && $secret && ! str_starts_with($secret, 'live_'), 503, 'Тестовый магазин ЮKassa не настроен.');

        try {
            /** @var Response $response */
            $response = $send(Http::acceptJson()->withBasicAuth($shop, $secret)->connectTimeout(3)->timeout(9));
        } catch (ConnectionException) {
            abort(503, 'ЮKassa временно недоступна. Повторите попытку.');
        }

        $data = $response->json();
        abort_unless($response->successful() && is_array($data), 502, 'ЮKassa не подтвердила запрос.');

        return $data;
    }
}

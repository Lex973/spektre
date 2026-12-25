<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class MarketData
{
    public function __construct(private DemoMarket $demo) {}

    public function exchangeRates(): array
    {
        if (config('services.market_demo')) {
            return ['EUR' => 0.92, 'RUB' => 90];
        }

        return Cache::remember('gecko:exchange-rates:usd', 300, function (): array {
            $rates = $this->gecko('/exchange_rates')['rates'] ?? [];
            $usd = $rates['usd']['value'] ?? 0;
            $eur = $rates['eur']['value'] ?? 0;
            $rub = $rates['rub']['value'] ?? 0;
            abort_unless($usd > 0 && $eur > 0 && $rub > 0, 503, 'Курсы валют временно недоступны.');

            return ['EUR' => $eur / $usd, 'RUB' => $rub / $usd];
        });
    }

    public function overview(): array
    {
        if (config('services.market_demo')) {
            return $this->demo->market();
        }

        $coins = Cache::remember('gecko:markets:100', 90, function (): array {
            $data = $this->gecko('/coins/markets', [
                'vs_currency' => 'usd', 'order' => 'market_cap_desc', 'per_page' => 100, 'sparkline' => 'true',
            ]);

            return array_map(fn (array $coin) => $this->normalize($coin), $data);
        });
        $summary = Cache::remember('gecko:global', 180, function (): array {
            $data = $this->gecko('/global')['data'] ?? [];

            return [
                'marketCap' => $data['total_market_cap']['usd'] ?? null,
                'volume' => $data['total_volume']['usd'] ?? null,
                'btcDominance' => $data['market_cap_percentage']['btc'] ?? null,
                'change' => $data['market_cap_change_percentage_24h_usd'] ?? null,
            ];
        });

        return ['summary' => $summary, 'coins' => $coins, 'demo' => false];
    }

    public function coin(string $id): array
    {
        if (config('services.market_demo')) {
            return collect($this->demo->coins())->firstWhere('id', $id) ?? abort(404, 'Монета не найдена.');
        }

        return Cache::remember("gecko:coin:$id", 75, function () use ($id): array {
            $data = $this->gecko("/coins/$id", ['localization' => 'false', 'tickers' => 'false', 'community_data' => 'false', 'developer_data' => 'false']);
            $market = $data['market_data'] ?? [];

            return $this->normalize([
                'id' => $data['id'], 'name' => $data['name'], 'symbol' => $data['symbol'],
                'market_cap_rank' => $data['market_cap_rank'] ?? null,
                'image' => $data['image']['large'] ?? null, 'last_updated' => $market['last_updated'] ?? $data['last_updated'] ?? null,
                'current_price' => $market['current_price']['usd'] ?? null,
                'market_cap' => $market['market_cap']['usd'] ?? null, 'total_volume' => $market['total_volume']['usd'] ?? null,
                'price_change_percentage_24h' => $market['price_change_percentage_24h'] ?? null,
            ]);
        });
    }

    public function chart(string $id, int $days): array
    {
        if (config('services.market_demo')) {
            return $this->demo->chart($this->coin($id), $days);
        }

        return Cache::remember("gecko:chart:$id:$days", 180, function () use ($id, $days): array {
            $data = $this->gecko("/coins/$id/market_chart", ['vs_currency' => 'usd', 'days' => $days]);

            return array_values(array_map(
                fn (array $point) => ['timestamp' => $point[0], 'price' => $point[1]],
                array_filter($data['prices'] ?? [], fn ($point) => is_array($point) && isset($point[0], $point[1])),
            ));
        });
    }

    public function prices(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        if (config('services.market_demo')) {
            return collect($this->demo->coins())->whereIn('id', $ids)->pluck('price', 'id')->all();
        }

        sort($ids);
        $prices = [];
        foreach (array_chunk($ids, 40) as $chunk) {
            $query = implode(',', $chunk);
            $batch = Cache::remember('gecko:portfolio:'.sha1($query), 90, function () use ($query): array {
                $rows = $this->gecko('/coins/markets', ['ids' => $query, 'vs_currency' => 'usd', 'per_page' => 40]);

                return collect($rows)->filter(fn ($row) => isset($row['id'], $row['current_price']))
                    ->pluck('current_price', 'id')->all();
            });
            $prices += $batch;
        }

        return $prices;
    }

    private function gecko(string $path, array $params = []): array
    {
        $key = config('services.coingecko.key');
        $client = Http::acceptJson()->connectTimeout(3)->timeout(7);
        if ($key) {
            $client->withHeader('x-cg-demo-api-key', $key);
        }

        try {
            $response = $client->get('https://api.coingecko.com/api/v3'.$path, $params);
        } catch (ConnectionException) {
            abort(503, 'Котировки временно недоступны.');
        }

        if ($response->notFound() && str_starts_with($path, '/coins/')) {
            abort(404, 'Монета не найдена.');
        }

        $data = $response->json();
        abort_unless($response->successful() && is_array($data), 503, 'Котировки временно недоступны.');

        return $data;
    }

    private function normalize(array $coin): array
    {
        $sparkline = $coin['sparkline_in_7d']['price'] ?? [];

        return [
            'id' => $coin['id'], 'name' => $coin['name'], 'symbol' => strtoupper($coin['symbol']),
            'rank' => $coin['market_cap_rank'] ?? null, 'image' => $coin['image'] ?? null,
            'price' => $coin['current_price'] ?? null, 'marketCap' => $coin['market_cap'] ?? null,
            'volume' => $coin['total_volume'] ?? null, 'change' => $coin['price_change_percentage_24h'] ?? null,
            'updatedAt' => $coin['last_updated'] ?? null,
            'sparkline' => array_values(array_filter($sparkline, fn ($index) => count($sparkline) <= 36 || $index % 5 === 0 || $index === count($sparkline) - 1, ARRAY_FILTER_USE_KEY)),
        ];
    }
}

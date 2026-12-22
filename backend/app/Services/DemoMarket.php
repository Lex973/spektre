<?php

namespace App\Services;

class DemoMarket
{
    private const ASSETS = [
        ['bitcoin', 'Bitcoin', 'BTC', 67482.16, 1330000000000, 37200000000, 2.48],
        ['ethereum', 'Ethereum', 'ETH', 3512.84, 423000000000, 18600000000, 1.36],
        ['tether', 'Tether', 'USDT', 1.0003, 112000000000, 48900000000, 0.03],
        ['binancecoin', 'BNB', 'BNB', 591.30, 87300000000, 1950000000, -0.85],
        ['solana', 'Solana', 'SOL', 158.72, 73400000000, 2640000000, 4.12],
        ['usd-coin', 'USDC', 'USDC', 0.9998, 32000000000, 5400000000, -0.02],
        ['ripple', 'XRP', 'XRP', 0.537, 29800000000, 1110000000, -1.32],
        ['dogecoin', 'Dogecoin', 'DOGE', 0.1428, 20500000000, 912000000, 2.91],
        ['the-open-network', 'Toncoin', 'TON', 6.43, 15900000000, 416000000, -2.13],
        ['cardano', 'Cardano', 'ADA', 0.449, 15600000000, 353000000, -1.25],
        ['avalanche-2', 'Avalanche', 'AVAX', 35.14, 13100000000, 586000000, 3.74],
        ['chainlink', 'Chainlink', 'LINK', 17.22, 10100000000, 498000000, -0.56],
    ];

    public function market(): array
    {
        return [
            'summary' => ['marketCap' => 2480000000000, 'volume' => 98650000000, 'btcDominance' => 53.62, 'change' => 2.34],
            'coins' => $this->coins(),
            'demo' => true,
        ];
    }

    public function coins(): array
    {
        return array_map(function (array $asset, int $index): array {
            [$id, $name, $symbol, $base, $marketCap, $volume, $change] = $asset;
            $price = round($base * (1 + sin(floor(now()->timestamp / 60) / 5 + $index) * 0.004), 8);

            return [
                'id' => $id,
                'name' => $name,
                'symbol' => $symbol,
                'rank' => $index + 1,
                'price' => $price,
                'marketCap' => $marketCap,
                'volume' => $volume,
                'change' => $change,
                'sparkline' => $this->series($price, $index, $change, 34),
                'image' => null,
                'updatedAt' => now()->toIso8601String(),
            ];
        }, self::ASSETS, array_keys(self::ASSETS));
    }

    public function chart(array $coin, int $days): array
    {
        $end = now()->timestamp * 1000;
        $step = $days * 86400000 / 71;
        $values = $this->series($coin['price'], $coin['rank'] + $days, $coin['change'], 72);

        return array_map(fn ($price, $index) => [
            'timestamp' => (int) ($end - (71 - $index) * $step),
            'price' => $price,
        ], $values, array_keys($values));
    }

    private function series(float $price, int $seed, float $change, int $length): array
    {
        return array_map(function (int $index) use ($price, $seed, $change, $length): float {
            $remaining = 1 - $index / ($length - 1);
            $wave = sin($index * 0.46 + $seed) * 0.012 + sin($index * 1.87 + $seed * 3) * 0.008;

            return round($price * (1 + ($wave - $change / 100) * $remaining), 8);
        }, range(0, $length - 1));
    }
}

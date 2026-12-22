<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class NewsFeed
{
    public function articles(string $language, string $query): array
    {
        if (config('services.news_demo')) {
            return $this->demo($language, $query);
        }

        $key = config('services.newsdata.key');
        abort_unless($key, 503, 'Новостная лента временно недоступна.');

        return Cache::remember('news:'.sha1("$language:$query"), 900, function () use ($language, $query, $key): array {
            $params = ['language' => $language];
            if ($query !== '') {
                $params['q'] = $query;
            }

            try {
                $response = Http::acceptJson()->withHeader('X-ACCESS-KEY', $key)->connectTimeout(3)->timeout(7)
                    ->get('https://newsdata.io/api/2/crypto', $params);
            } catch (ConnectionException) {
                abort(503, 'Новостная лента временно недоступна.');
            }
            abort_unless($response->successful() && $response->json('status') === 'success', 503, 'Новостная лента временно недоступна.');

            return collect($response->json('results', []))
                ->filter(fn ($row) => isset($row['title'], $row['url']) && in_array(parse_url($row['url'], PHP_URL_SCHEME), ['http', 'https'], true))
                ->take(9)
                ->map(fn ($row) => [
                    'title' => $row['title'], 'url' => $row['url'],
                    'source' => $row['source']['name'] ?? 'NewsData.io', 'publishedAt' => $row['published_at'] ?? null,
                ])->values()->all();
        });
    }

    private function demo(string $language, string $query): array
    {
        $articles = $language === 'en'
            ? [['How the Bitcoin market works', 'https://bitcoin.org/en/how-it-works'], ['Ethereum and decentralized applications', 'https://ethereum.org/en/what-is-ethereum/'], ['Introduction to the Solana ecosystem', 'https://solana.com/learn']]
            : [['Как устроен рынок Bitcoin', 'https://bitcoin.org/ru/how-it-works'], ['Ethereum и децентрализованные приложения', 'https://ethereum.org/ru/what-is-ethereum/'], ['Знакомство с экосистемой Solana', 'https://solana.com/learn']];

        return collect($articles)
            ->filter(fn ($article) => $query === '' || mb_stripos($article[0], $query) !== false)
            ->map(fn ($article) => ['title' => $article[0], 'url' => $article[1], 'source' => 'Демо-подборка', 'publishedAt' => null])
            ->values()->all();
    }
}

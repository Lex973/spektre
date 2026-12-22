<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class MarketTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.market_demo' => false,
            'services.news_demo' => false,
            'services.coingecko.key' => 'fake-gecko-key',
            'services.newsdata.key' => 'fake-news-key',
        ]);
        Http::preventStrayRequests();
    }

    public function test_market_normalizes_coingecko_summary_and_coins(): void
    {
        Http::fake([
            'api.coingecko.com/api/v3/global*' => Http::response(['data' => [
                'total_market_cap' => ['usd' => 1000000],
                'total_volume' => ['usd' => 20000],
                'market_cap_percentage' => ['btc' => 55.4],
                'market_cap_change_percentage_24h_usd' => -2.5,
            ]]),
            'api.coingecko.com/api/v3/coins/markets*' => Http::response([[
                'id' => 'bitcoin', 'name' => 'Bitcoin', 'symbol' => 'btc', 'market_cap_rank' => 1,
                'current_price' => 60000.25, 'market_cap' => 900000, 'total_volume' => 100,
                'price_change_percentage_24h' => 2.5, 'sparkline_in_7d' => ['price' => [59000, 60000]],
            ]]),
        ]);

        $this->getJson('/api/market')->assertOk()
            ->assertJsonPath('summary.marketCap', 1000000)
            ->assertJsonPath('summary.btcDominance', 55.4)
            ->assertJsonPath('coins.0.symbol', 'BTC')
            ->assertJsonPath('coins.0.sparkline.1', 60000)
            ->assertJsonPath('demo', false);
        $this->getJson('/api/market')->assertOk();
        Http::assertSentCount(2);
        Http::assertSent(fn ($request) => str_contains($request->url(), '/coins/markets?') && str_contains($request->url(), 'per_page=100'));
        $this->assertCount(2, Http::recorded(
            fn ($request) => $request->hasHeader('x-cg-demo-api-key', 'fake-gecko-key')
                && ! str_contains($request->url(), 'fake-gecko-key'),
        ));
    }

    public function test_coin_chart_validates_period_and_formats_history(): void
    {
        Http::fake([
            'api.coingecko.com/api/v3/coins/bitcoin/market_chart*' => Http::response(['prices' => [
                [1725211000000, 62000.5],
                [1725212000000, 62500.3],
            ]]),
        ]);

        $this->getJson('/api/coins/bitcoin/chart?days=7')->assertOk()
            ->assertJsonPath('points.0.price', 62000.5)
            ->assertJsonPath('points.1.timestamp', 1725212000000);
        $this->getJson('/api/coins/bitcoin/chart?days=1000')->assertUnprocessable();
    }

    public function test_news_keeps_only_safe_links_and_passes_search_and_language(): void
    {
        Http::fake(['newsdata.io/api/2/crypto*' => Http::response([
            'status' => 'success', 'results' => [
                ['id' => 'a', 'title' => 'Обзор Bitcoin', 'url' => 'https://example.com/bitcoin', 'source' => ['name' => 'Издание']],
                ['id' => 'b', 'title' => 'Некорректная ссылка', 'url' => 'javascript:alert(1)'],
            ],
        ])]);

        $this->getJson('/api/news?q=bitcoin&lang=ru')->assertOk()
            ->assertJsonCount(1, 'articles')->assertJsonPath('articles.0.title', 'Обзор Bitcoin');
        Http::assertSent(fn ($request) => str_contains($request->url(), 'language=ru') && str_contains($request->url(), 'q=bitcoin'));
    }

    public function test_provider_failure_returns_an_explicit_unavailable_status(): void
    {
        Http::fake(['api.coingecko.com/*' => Http::response([], 429)]);
        $this->getJson('/api/market')->assertServiceUnavailable();
    }

    public function test_news_demo_can_stay_enabled_with_live_market_data(): void
    {
        config(['services.news_demo' => true, 'services.newsdata.key' => null]);

        $this->getJson('/api/news?lang=ru')->assertOk()
            ->assertJsonPath('demo', true)
            ->assertJsonPath('articles.0.source', 'Демо-подборка');
        Http::assertNothingSent();
    }
}

<?php

namespace App\Http\Controllers;

use App\Services\MarketData;
use App\Services\NewsFeed;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MarketController extends Controller
{
    public function index(MarketData $market): JsonResponse
    {
        return response()->json($market->overview());
    }

    public function exchangeRates(MarketData $market): JsonResponse
    {
        return response()->json($market->exchangeRates());
    }

    public function coin(MarketData $market, string $coin): JsonResponse
    {
        return response()->json(['coin' => $market->coin($coin), 'demo' => (bool) config('services.market_demo')]);
    }

    public function chart(Request $request, MarketData $market, string $coin): JsonResponse
    {
        $request->validate(['days' => ['sometimes', 'integer', 'in:1,7,30']]);

        return response()->json(['points' => $market->chart($coin, $request->integer('days', 1))]);
    }

    public function news(Request $request, NewsFeed $news): JsonResponse
    {
        $request->validate(['lang' => ['sometimes', 'string', 'in:ru,en'], 'q' => ['nullable', 'string', 'max:80']]);

        return response()->json([
            'articles' => $news->articles($request->input('lang', 'ru'), trim((string) $request->input('q'))),
            'demo' => (bool) config('services.news_demo'),
        ]);
    }
}

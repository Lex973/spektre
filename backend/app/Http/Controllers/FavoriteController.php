<?php

namespace App\Http\Controllers;

use App\Models\Favorite;
use App\Services\MarketData;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class FavoriteController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json(['favorites' => Favorite::where('user_id', $request->user()->id)->latest()->get()])
            ->header('Cache-Control', 'no-store');
    }

    public function store(Request $request, MarketData $market, string $coin): JsonResponse
    {
        $asset = $market->coin($coin);
        Favorite::firstOrCreate(
            ['user_id' => $request->user()->id, 'coin_id' => $coin],
            ['name' => $asset['name'], 'symbol' => $asset['symbol']],
        );

        return response()->json(['favorite' => true]);
    }

    public function destroy(Request $request, string $coin): Response
    {
        Favorite::where('user_id', $request->user()->id)->where('coin_id', $coin)->delete();

        return response()->noContent();
    }
}

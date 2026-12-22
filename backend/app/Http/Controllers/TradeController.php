<?php

namespace App\Http\Controllers;

use App\Services\Trading;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TradeController extends Controller
{
    public function store(Request $request, Trading $trading): JsonResponse
    {
        $order = $request->validate([
            'coin' => ['required', 'string', 'regex:/^[a-z0-9][a-z0-9-]{0,99}$/D'],
            'side' => ['required', 'in:buy,sell'],
            'quantity' => ['required', 'string', 'regex:/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,12})?$/D'],
            'requestId' => ['required', 'uuid'],
        ], [
            'quantity.regex' => 'Введите количество, максимум 12 знаков после запятой.',
        ]);
        $trade = $trading->execute($request->user(), $order);

        return response()->json(['trade' => $trade, 'balance' => $trade->balance_after], 201);
    }

    public function valuation(Request $request, Trading $trading): JsonResponse
    {
        return response()->json($trading->valuation($request->user()))->header('Cache-Control', 'no-store');
    }
}

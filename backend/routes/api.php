<?php

use App\Http\Controllers\AccountController;
use App\Http\Controllers\FavoriteController;
use App\Http\Controllers\MarketController;
use App\Http\Controllers\TopUpController;
use App\Http\Controllers\TradeController;
use Illuminate\Support\Facades\Route;

Route::get('/market', [MarketController::class, 'index']);
Route::get('/exchange-rates', [MarketController::class, 'exchangeRates']);
Route::get('/coins/{coin}/chart', [MarketController::class, 'chart'])->where('coin', '[a-z0-9][a-z0-9-]{0,99}');
Route::get('/coins/{coin}', [MarketController::class, 'coin'])->where('coin', '[a-z0-9][a-z0-9-]{0,99}');
Route::get('/news', [MarketController::class, 'news']);

Route::get('/session', [AccountController::class, 'session']);
Route::middleware('throttle:10,1')->group(function () {
    Route::post('/register', [AccountController::class, 'register']);
    Route::post('/login', [AccountController::class, 'login']);
});
Route::post('/yookassa/webhook', [TopUpController::class, 'webhook'])->middleware('throttle:120,1');

Route::middleware('auth')->group(function () {
    Route::get('/profile', [AccountController::class, 'profile']);
    Route::patch('/profile', [AccountController::class, 'updateProfile'])->middleware('throttle:10,1');
    Route::post('/logout', [AccountController::class, 'logout']);
    Route::post('/topups', [TopUpController::class, 'create'])->middleware('throttle:20,1');
    Route::post('/topups/{payment}/check', [TopUpController::class, 'check'])->middleware('throttle:60,1');
    Route::match(['get', 'post'], '/topups/{payment}/demo', [TopUpController::class, 'demo']);
    Route::post('/trades', [TradeController::class, 'store'])->middleware('throttle:30,1');
    Route::get('/portfolio/valuation', [TradeController::class, 'valuation']);
    Route::get('/favorites', [FavoriteController::class, 'index']);
    Route::put('/favorites/{coin}', [FavoriteController::class, 'store'])->where('coin', '[a-z0-9][a-z0-9-]{0,99}');
    Route::delete('/favorites/{coin}', [FavoriteController::class, 'destroy'])->where('coin', '[a-z0-9][a-z0-9-]{0,99}');
});

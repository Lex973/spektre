<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('positions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('coin_id', 100);
            $table->string('name');
            $table->string('symbol', 100);
            $table->decimal('quantity', 28, 12);
            $table->decimal('cost_basis', 22, 2);
            $table->timestampsTz();
            $table->unique(['user_id', 'coin_id']);
        });

        Schema::create('trades', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->uuid('request_key');
            $table->string('coin_id', 100);
            $table->string('symbol', 100);
            $table->string('side', 4);
            $table->decimal('quantity', 28, 12);
            $table->decimal('price', 30, 14);
            $table->decimal('total', 22, 2);
            $table->decimal('realized_pnl', 22, 2)->nullable();
            $table->decimal('balance_after', 22, 2);
            $table->timestampsTz();
            $table->unique(['user_id', 'request_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trades');
        Schema::dropIfExists('positions');
    }
};

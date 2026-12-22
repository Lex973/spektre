<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->decimal('balance', 22, 2)->default(0);
        });

        Schema::create('top_ups', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->uuid('request_key');
            $table->unsignedSmallInteger('package');
            $table->string('status', 20)->default('creating');
            $table->boolean('simulation')->default(false);
            $table->string('provider_id')->nullable()->unique();
            $table->text('confirmation_url')->nullable();
            $table->timestampTz('credited_at')->nullable();
            $table->timestampsTz();
            $table->unique(['user_id', 'request_key']);
        });

        Schema::create('favorites', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('coin_id', 100);
            $table->string('name');
            $table->string('symbol', 100);
            $table->timestampsTz();
            $table->unique(['user_id', 'coin_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('favorites');
        Schema::dropIfExists('top_ups');
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('balance'));
    }
};

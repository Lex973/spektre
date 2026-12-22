<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class Trade extends Model
{
    use HasUlids;

    protected $fillable = [
        'user_id', 'request_key', 'coin_id', 'symbol', 'side', 'quantity', 'price',
        'total', 'realized_pnl', 'balance_after',
    ];

    protected $hidden = ['user_id', 'request_key', 'updated_at'];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:12', 'price' => 'decimal:14', 'total' => 'decimal:2',
            'realized_pnl' => 'decimal:2', 'balance_after' => 'decimal:2',
        ];
    }
}

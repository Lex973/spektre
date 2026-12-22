<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Position extends Model
{
    protected $fillable = ['user_id', 'coin_id', 'name', 'symbol', 'quantity', 'cost_basis'];

    protected function casts(): array
    {
        return ['quantity' => 'decimal:12', 'cost_basis' => 'decimal:2'];
    }

    public function details(): array
    {
        return $this->only('coin_id', 'name', 'symbol', 'quantity', 'cost_basis') + [
            'average_price' => bcdiv($this->cost_basis, $this->quantity, 14),
        ];
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

class TopUp extends Model
{
    use HasUlids;

    public const PACKAGES = [1000, 2000, 5000];

    protected $fillable = [
        'user_id', 'request_key', 'package', 'status', 'simulation',
        'provider_id', 'confirmation_url', 'credited_at',
    ];

    protected function casts(): array
    {
        return ['credited_at' => 'immutable_datetime', 'simulation' => 'boolean', 'package' => 'integer'];
    }

    public function details(): array
    {
        return [
            'id' => $this->id,
            'package' => $this->package,
            'status' => $this->status,
            'confirmationUrl' => $this->confirmation_url,
            'createdAt' => $this->created_at->toIso8601String(),
            'creditedAt' => $this->credited_at?->toIso8601String(),
        ];
    }
}

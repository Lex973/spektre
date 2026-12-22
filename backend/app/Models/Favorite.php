<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Favorite extends Model
{
    protected $fillable = ['user_id', 'coin_id', 'name', 'symbol'];

    protected $hidden = ['id', 'user_id', 'created_at', 'updated_at'];
}

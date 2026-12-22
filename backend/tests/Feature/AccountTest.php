<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AccountTest extends TestCase
{
    use RefreshDatabase;

    public function test_registration_starts_an_authenticated_session(): void
    {
        $this->postJson('/api/register', [
            'name' => 'Мария', 'email' => 'maria@example.com', 'password' => 'safe-password',
            'password_confirmation' => 'safe-password',
        ])->assertCreated()->assertJsonPath('user.email', 'maria@example.com');

        $user = User::where('email', 'maria@example.com')->sole();
        $this->assertTrue(Hash::check('safe-password', $user->password));
        $this->getJson('/api/session')->assertOk()->assertJsonPath('user.id', $user->id)
            ->assertJsonStructure(['csrf']);
    }

    public function test_duplicate_email_is_rejected_case_insensitively(): void
    {
        User::factory()->create(['email' => 'maria@example.com']);

        $this->postJson('/api/register', [
            'name' => 'Мария', 'email' => 'MARIA@example.com', 'password' => 'safe-password',
            'password_confirmation' => 'safe-password',
        ])->assertUnprocessable()->assertJsonValidationErrors(['email']);

        $this->assertDatabaseCount('users', 1);
    }

    public function test_login_and_logout_control_access_to_profile(): void
    {
        User::factory()->create([
            'email' => 'maria@example.com', 'password' => Hash::make('safe-password'),
        ]);

        $this->getJson('/api/profile')->assertUnauthorized();
        $this->postJson('/api/login', [
            'email' => 'maria@example.com', 'password' => 'incorrect',
        ])->assertUnprocessable();
        $this->postJson('/api/login', [
            'email' => 'MARIA@example.com', 'password' => 'safe-password',
        ])->assertOk();
        $this->getJson('/api/profile')->assertOk()->assertJsonPath('user.email', 'maria@example.com');
        $this->postJson('/api/logout')->assertNoContent();
        $this->getJson('/api/profile')->assertUnauthorized();
    }
}

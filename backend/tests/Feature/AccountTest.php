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

    public function test_only_an_authenticated_user_can_update_their_profile(): void
    {
        $user = User::factory()->create(['email' => 'maria@example.com', 'balance' => '42.00']);
        $other = User::factory()->create();
        $payload = ['name' => 'Мария', 'email' => 'MARIA@example.com', 'id' => $other->id, 'balance' => 999];

        $this->patchJson('/api/profile', $payload)->assertUnauthorized();
        $this->actingAs($user)->patchJson('/api/profile', $payload)
            ->assertOk()->assertExactJson(['user' => ['id' => $user->id, 'name' => 'Мария', 'email' => 'maria@example.com']]);
        $this->assertSame('42.00', $user->refresh()->balance);
        $this->assertSame($other->name, $other->refresh()->name);
    }

    public function test_email_change_requires_the_password_and_a_unique_address(): void
    {
        $user = User::factory()->create(['email' => 'maria@example.com', 'password' => Hash::make('safe-password')]);
        User::factory()->create(['email' => 'taken@example.com']);

        $this->actingAs($user);
        $data = ['name' => 'Мария', 'email' => 'NEW@example.com'];
        $this->patchJson('/api/profile', $data)->assertUnprocessable()->assertJsonValidationErrors(['current_password']);
        $this->patchJson('/api/profile', $data + ['current_password' => 'incorrect'])
            ->assertUnprocessable()->assertJsonValidationErrors(['current_password']);
        $this->patchJson('/api/profile', array_replace($data, ['email' => 'TAKEN@example.com', 'current_password' => 'safe-password']))
            ->assertUnprocessable()->assertJsonValidationErrors(['email']);
        $this->assertSame('maria@example.com', $user->refresh()->email);

        $this->patchJson('/api/profile', $data + ['current_password' => 'safe-password'])
            ->assertOk()->assertJsonPath('user.email', 'new@example.com');
        $this->getJson('/api/session')->assertOk()->assertJsonPath('user.email', 'new@example.com');
        $this->assertNull($user->refresh()->email_verified_at);
        $this->postJson('/api/logout')->assertNoContent();
        $this->postJson('/api/login', ['email' => 'new@example.com', 'password' => 'safe-password'])->assertOk();
    }
}

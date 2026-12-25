<?php

namespace App\Http\Controllers;

use App\Models\Favorite;
use App\Models\TopUp;
use App\Models\User;
use App\Services\Trading;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AccountController extends Controller
{
    private const EMAIL_TAKEN = 'Аккаунт с этой почтой уже существует.';

    public function session(Request $request): JsonResponse
    {
        return response()->json(['user' => $this->userData($request->user()), 'csrf' => $request->session()->token()])
            ->header('Cache-Control', 'no-store');
    }

    public function register(Request $request): JsonResponse
    {
        $this->normalizeEmail($request);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'string', 'email', 'max:254', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'max:72', 'confirmed'],
        ], [
            'name.required' => 'Укажите имя.',
            'email.email' => 'Укажите корректную почту.',
            'email.unique' => self::EMAIL_TAKEN,
            'password.min' => 'Пароль должен содержать не менее 8 символов.',
            'password.confirmed' => 'Пароли не совпадают.',
        ]);

        if (strlen($data['password']) > 72) {
            throw ValidationException::withMessages(['password' => 'Пароль слишком длинный.']);
        }

        $user = User::create($data);
        Auth::login($user);
        $request->session()->regenerate();

        return response()->json(['user' => $this->userData($user)], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $this->normalizeEmail($request);
        $credentials = $request->validate([
            'email' => ['required', 'email', 'max:254'],
            'password' => ['required', 'string', 'max:72'],
        ]);

        if (strlen($credentials['password']) > 72 || ! Auth::attempt($credentials)) {
            throw ValidationException::withMessages(['email' => 'Неверная почта или пароль.']);
        }
        $request->session()->regenerate();

        return response()->json(['user' => $this->userData($request->user())]);
    }

    public function logout(Request $request): Response
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }

    public function profile(Request $request, Trading $trading): JsonResponse
    {
        $user = $request->user()->refresh();

        return response()->json([
            'user' => $this->userData($user),
            'balance' => $user->balance,
            'packages' => TopUp::PACKAGES,
            'topups' => TopUp::where('user_id', $user->id)->latest()->limit(100)->get()->map->details(),
            'favorites' => Favorite::where('user_id', $user->id)->latest()->get(),
            'paymentDemo' => (bool) config('services.yookassa.demo'),
        ] + $trading->history($user))->header('Cache-Control', 'no-store');
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $user = $request->user();
        $this->normalizeEmail($request);
        $emailChanged = $request->input('email') !== $user->email;
        $password = $request->input('current_password');
        if ($emailChanged && is_string($password) && strlen($password) > 72) {
            throw ValidationException::withMessages(['current_password' => 'Текущий пароль неверен.']);
        }

        $data = $request->validate([
            'name' => ['bail', 'required', 'string', 'max:80'],
            'email' => ['bail', 'required', 'string', 'email', 'max:254', Rule::unique('users')->ignore($user)],
            'current_password' => $emailChanged ? ['bail', 'required', 'string', 'max:72', 'current_password'] : ['exclude'],
        ], [
            'name.required' => 'Укажите имя.',
            'name.max' => 'Имя должно содержать не более 80 символов.',
            'email.required' => 'Укажите корректную почту.',
            'email.email' => 'Укажите корректную почту.',
            'email.max' => 'Укажите корректную почту.',
            'email.unique' => self::EMAIL_TAKEN,
            'current_password.required' => 'Введите текущий пароль для смены почты.',
            'current_password.max' => 'Текущий пароль неверен.',
            'current_password.current_password' => 'Текущий пароль неверен.',
        ]);

        $user->fill(['name' => $data['name'], 'email' => $data['email']]);
        if ($emailChanged) {
            $user->email_verified_at = null;
        }

        try {
            $user->save();
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['email' => self::EMAIL_TAKEN]);
        }

        return response()->json(['user' => $this->userData($user)])->header('Cache-Control', 'no-store');
    }

    private function normalizeEmail(Request $request): void
    {
        $email = $request->input('email');
        if (is_string($email)) {
            $request->merge(['email' => Str::lower(trim($email))]);
        }
    }

    private function userData(?User $user): ?array
    {
        return $user?->only('id', 'name', 'email');
    }
}

<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AuthProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request, AuthProfile $profiles): JsonResponse
    {
        abort_unless($request->hasSession(), 403);

        $unexpected = array_diff(array_keys($request->all()), [
            'name', 'email', 'password', 'password_confirmation',
        ]);
        if ($unexpected !== []) {
            throw ValidationException::withMessages(['request' => 'Unexpected registration fields are not allowed.']);
        }

        $this->normalizeEmail($request);
        $data = Validator::make($request->all(), [
            'name' => ['required', 'string', 'min:2', 'max:160'],
            'email' => ['required', 'string', 'email:rfc', 'max:254', 'unique:users,email'],
            'password' => ['required', 'string', Password::min(12), 'confirmed'],
        ])->validate();

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'],
        ]);

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return response()->json(['data' => $profiles->for($user)], 201);
    }

    public function login(Request $request, AuthProfile $profiles): JsonResponse
    {
        abort_unless($request->hasSession(), 403);

        $this->normalizeEmail($request);
        $data = Validator::make($request->all(), [
            'email' => ['required', 'string', 'email:rfc'],
            'password' => ['required', 'string'],
        ])->validate();

        if (! Auth::guard('web')->attempt($data)) {
            return response()->json(['message' => 'Invalid credentials.'], 401);
        }

        if (Auth::guard('web')->user()->suspended_at !== null) {
            // Only someone with the right password learns that the account is suspended.
            Auth::guard('web')->logout();

            return response()->json(['message' => 'This account is suspended.', 'code' => 'account_suspended'], 403);
        }

        $request->session()->regenerate();

        return response()->json(['data' => $profiles->for(Auth::guard('web')->user())]);
    }

    public function me(Request $request, AuthProfile $profiles): JsonResponse
    {
        $user = $request->user('sanctum');

        return response()->json(['data' => $user === null ? null : $profiles->for($user)]);
    }

    public function updateProfile(Request $request, AuthProfile $profiles): JsonResponse
    {
        $unexpected = array_diff(array_keys($request->all()), ['name']);
        if ($unexpected !== []) {
            throw ValidationException::withMessages(['request' => 'Unexpected profile fields are not allowed.']);
        }

        if (is_string($request->input('name'))) {
            $request->merge(['name' => trim($request->input('name'))]);
        }

        $data = Validator::make($request->all(), [
            'name' => ['required', 'string', 'min:2', 'max:160'],
        ])->validate();

        $user = $request->user();
        $user->forceFill(['name' => $data['name']])->save();

        return response()->json(['data' => $profiles->for($user->refresh())]);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        Auth::guard('sanctum')->forgetUser();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(status: 204);
    }

    private function normalizeEmail(Request $request): void
    {
        $email = $request->input('email');
        if (is_string($email)) {
            $request->merge(['email' => Str::lower(trim($email))]);
        }
    }
}

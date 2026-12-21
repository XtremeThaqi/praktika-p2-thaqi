<?php

namespace App\Support;

use App\Models\Order;
use App\Models\PickupToken;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;

class PickupTokenService
{
    public const CODE_LENGTH = 24;

    /** Staff who picked the order from the ready list confirm it with only the code's last characters. */
    public const ENDING_LENGTH = 4;

    /**
     * Crockford-style base32 alphabet: no I, L, O or U, so the manual code is
     * less ambiguous when read aloud or typed from a phone screen.
     */
    private const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

    public function issue(Order $order): PickupToken
    {
        do {
            $code = $this->generateCode();
            $hash = $this->hash($code);
        } while (PickupToken::where('token_hash', $hash)->exists());

        return PickupToken::create([
            'order_id' => $order->id,
            'token_hash' => $hash,
            'token_ciphertext' => Crypt::encryptString($code),
        ]);
    }

    public function normalize(string $value): ?string
    {
        return $this->normalizeTo($value, self::CODE_LENGTH);
    }

    public function findByCode(string $value): ?PickupToken
    {
        $normalized = $this->normalize($value);

        if ($normalized === null) {
            return null;
        }

        return PickupToken::where('token_hash', $this->hash($normalized))->first();
    }

    public function matches(PickupToken $token, string $value): bool
    {
        $normalized = $this->normalize($value);

        return $normalized !== null && hash_equals($token->token_hash, $this->hash($normalized));
    }

    public function matchesEnding(PickupToken $token, string $value): bool
    {
        $ending = $this->normalizeTo($value, self::ENDING_LENGTH);
        if ($ending === null) {
            return false;
        }

        try {
            return hash_equals(substr($this->reveal($token), -self::ENDING_LENGTH), $ending);
        } catch (DecryptException) {
            return false;
        }
    }

    public function reveal(PickupToken $token): string
    {
        return Crypt::decryptString($token->token_ciphertext);
    }

    public function hash(string $normalizedCode): string
    {
        return hash('sha256', $normalizedCode);
    }

    private function normalizeTo(string $value, int $length): ?string
    {
        $normalized = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $value) ?? '');
        $normalized = str_replace(['O', 'I', 'L'], ['0', '1', '1'], $normalized);

        if (strlen($normalized) !== $length) {
            return null;
        }

        for ($index = 0; $index < $length; $index++) {
            if (! str_contains(self::ALPHABET, $normalized[$index])) {
                return null;
            }
        }

        return $normalized;
    }

    private function generateCode(): string
    {
        $bits = '';

        foreach (str_split(random_bytes(15)) as $byte) {
            $bits .= str_pad(decbin(ord($byte)), 8, '0', STR_PAD_LEFT);
        }

        $code = '';
        for ($offset = 0; $offset < self::CODE_LENGTH * 5; $offset += 5) {
            $code .= self::ALPHABET[bindec(substr($bits, $offset, 5))];
        }

        return $code;
    }
}

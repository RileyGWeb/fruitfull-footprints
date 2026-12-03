<?php

namespace App\Models;

use Database\Factories\MemberFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

/**
 * `role` and the login columns (`password_hash`, `password_lookup`, `password_encrypted`,
 * `auth_version`) are not fillable: only the leader-only paths in MemberController and
 * App\Services\Logins write them.
 */
#[Fillable(['name', 'tone', 'gifts', 'line', 'family', 'interests', 'good_to_know', 'married'])]
#[Hidden(['password_hash', 'password_lookup', 'password_encrypted'])]
class Member extends Model
{
    /** @use HasFactory<MemberFactory> */
    use HasFactory;

    /** Avatar tones, in the order new members cycle through them. */
    public const TONES = ['sage', 'accent', 'sand', 'clay', 'berry', 'slate'];

    /** What a person can be in the group. The hidden super admin is a third thing: not a member at all. */
    public const ROLES = ['member', 'leader'];

    public const GIFTS = [
        'Encouragement', 'Mercy', 'Hospitality', 'Teaching', 'Serving', 'Music', 'Giving', 'Leadership',
        'Wisdom', 'Faith', 'Prayer', 'Administration', 'Shepherding', 'Knowledge', 'Evangelism',
    ];

    /** @var array<string, mixed> */
    protected $attributes = ['gifts' => '[]', 'role' => 'member', 'auth_version' => 1, 'married' => false];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['gifts' => 'array', 'married' => 'boolean', 'auth_version' => 'integer', 'password_encrypted' => 'encrypted'];
    }

    public function isLeader(): bool
    {
        return $this->role === 'leader';
    }

    public function hasLogin(): bool
    {
        return filled($this->password_hash);
    }

    /**
     * Whether a leader can read this person's password back: they have a login and it was set
     * since passwords were kept encrypted. Looks at the stored column without decrypting it, so
     * listing everyone stays cheap.
     */
    public function hasViewablePassword(): bool
    {
        return $this->hasLogin() && filled($this->getRawOriginal('password_encrypted'));
    }

    /**
     * @return HasMany<MemberDate, $this>
     */
    public function dates(): HasMany
    {
        return $this->hasMany(MemberDate::class)->orderBy('id');
    }

    /**
     * @return HasMany<PrayerRequest, $this>
     */
    public function prayers(): HasMany
    {
        return $this->hasMany(PrayerRequest::class);
    }

    /**
     * The first word of the name, as used in activity copy ("New prayer request for Sarah").
     *
     * @return Attribute<string, never>
     */
    protected function firstName(): Attribute
    {
        return Attribute::get(fn (): string => Str::before(trim($this->name), ' '));
    }
}

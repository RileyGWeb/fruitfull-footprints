<?php

namespace Tests\Feature;

use App\Models\Member;
use App\Services\Logins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/**
 * The Admin screen's way of getting someone in: read their password back, or give them a new one.
 * Both are leaders' work, and neither puts a password anywhere it could be read by accident.
 */
class MemberPasswordTest extends TestCase
{
    use RefreshDatabase;

    private const FORBIDDEN = ['message' => 'You don’t have access to do that.'];

    // ── reading it back ─────────────────────────────────────────────────────

    public function test_a_leader_reads_back_a_password_that_was_set(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reveal")
            ->assertOk()
            ->assertExactJson(['password' => 'porch-light-on']);
    }

    public function test_the_super_admin_reads_one_back_too(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $this->unlocked()->postJson("/api/members/{$sarah->id}/password/reveal")
            ->assertOk()
            ->assertExactJson(['password' => 'porch-light-on']);
    }

    public function test_a_password_is_kept_encrypted_not_as_itself(): void
    {
        $member = Member::factory()->withLogin('porch-light-on')->create();

        $raw = DB::table('members')->where('id', $member->id)->value('password_encrypted');

        $this->assertNotNull($raw);
        $this->assertStringNotContainsString('porch-light-on', $raw);
        $this->assertStringNotContainsString('porch-light-on', json_encode(DB::table('members')->get()));
    }

    public function test_one_set_before_passwords_were_kept_cannot_be_read_and_says_so(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();
        DB::table('members')->where('id', $sarah->id)->update(['password_encrypted' => null]);

        $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reveal")
            ->assertNotFound()
            ->assertJsonPath('message', 'That password can’t be shown. Give them a new one instead.');
    }

    public function test_someone_with_no_login_has_nothing_to_read(): void
    {
        $sarah = Member::factory()->create();

        $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reveal")->assertNotFound();
    }

    public function test_a_password_the_app_key_cannot_open_is_treated_as_not_kept(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        // The encrypter is built once from the key, so rebuild it with a different one.
        config(['app.key' => 'base64:'.base64_encode(random_bytes(32))]);
        app()->forgetInstance('encrypter');
        Crypt::clearResolvedInstance('encrypter');

        $this->assertNull(app(Logins::class)->reveal($sarah->fresh()));
    }

    public function test_taking_a_login_away_forgets_the_password_too(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $this->asLeader()->deleteJson("/api/members/{$sarah->id}/login")->assertOk()->assertJsonPath('can_reveal', false);

        $this->assertNull(DB::table('members')->where('id', $sarah->id)->value('password_encrypted'));
    }

    public function test_a_leader_typing_a_new_password_replaces_what_can_be_read(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $this->asLeader()->patchJson("/api/members/{$sarah->id}", ['password' => 'kettle-on-the-stove'])->assertOk();

        $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reveal")->assertOk()->assertExactJson(['password' => 'kettle-on-the-stove']);
    }

    // ── giving a new one ────────────────────────────────────────────────────

    public function test_a_leader_gives_someone_a_new_password_that_works_at_once(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $password = $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reset")
            ->assertOk()
            ->assertJsonStructure(['password'])
            ->json('password');

        $this->assertMatchesRegularExpression('/^[a-z]+-[a-z]+-\d\d$/', $password);
        $this->assertNull(app(Logins::class)->passwordProblem($password, $sarah), 'It passes the same checks as a typed one.');

        $this->flushSession();
        $this->postJson('/api/unlock', ['password' => 'porch-light-on'])->assertUnprocessable();
        $this->postJson('/api/unlock', ['password' => $password])->assertOk()->assertJsonPath('viewer.member_id', $sarah->id);
    }

    public function test_it_works_for_someone_with_no_login_yet(): void
    {
        $sarah = Member::factory()->create();

        $password = $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reset")->assertOk()->json('password');

        $this->assertTrue($sarah->fresh()->hasLogin());
        $this->assertTrue(Hash::check($password, $sarah->fresh()->password_hash));
        $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reveal")->assertOk()->assertExactJson(['password' => $password]);
    }

    public function test_a_new_password_signs_their_other_devices_out(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();
        $before = $sarah->fresh()->auth_version;

        $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reset")->assertOk();

        $this->assertSame($before + 1, $sarah->fresh()->auth_version);
        $this->flushSession();
        $this->signedInAs($sarah->setAttribute('auth_version', $before))->getJson('/api/snapshot')->assertUnauthorized();
    }

    public function test_a_leader_giving_themselves_a_new_one_stays_signed_in(): void
    {
        $leader = Member::factory()->leader()->withLogin('porch-light-on')->create();

        $this->asLeader($leader)->postJson("/api/members/{$leader->id}/password/reset")->assertOk();
        $this->getJson('/api/snapshot')->assertOk();
    }

    public function test_every_generated_password_is_different_from_everyone_elses(): void
    {
        $taken = collect(range(1, 40))->map(fn () => app(Logins::class)->generatePassword());

        $this->assertSame($taken->count(), $taken->unique()->count());
        $taken->each(fn (string $password) => $this->assertNull(app(Logins::class)->passwordProblem($password)));
    }

    // ── who may ─────────────────────────────────────────────────────────────

    public function test_a_member_can_do_neither_and_nothing_changes(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();
        $before = $sarah->fresh()->auth_version;

        foreach (['reveal', 'reset'] as $move) {
            $this->asMember()->postJson("/api/members/{$sarah->id}/password/{$move}")
                ->assertForbidden()
                ->assertExactJson(self::FORBIDDEN);
        }

        $this->assertSame($before, $sarah->fresh()->auth_version);
        $this->assertTrue(Hash::check('porch-light-on', $sarah->fresh()->password_hash));
    }

    public function test_a_member_cannot_read_their_own_either(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $this->asMember($sarah)->postJson("/api/members/{$sarah->id}/password/reveal")->assertForbidden();
    }

    public function test_nobody_signed_in_gets_nothing(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $this->postJson("/api/members/{$sarah->id}/password/reveal")->assertUnauthorized();
        $this->postJson("/api/members/{$sarah->id}/password/reset")->assertUnauthorized();
    }

    public function test_an_unknown_person_is_not_found(): void
    {
        $this->asLeader()->postJson('/api/members/99999/password/reveal')->assertNotFound();
    }

    // ── where it must not show up ───────────────────────────────────────────

    public function test_a_password_is_never_in_the_snapshot_or_a_member_but_a_leader_is_told_it_can_be_read(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();
        $quiet = Member::factory()->create();

        $leader = $this->asLeader();
        $snapshot = $leader->getJson('/api/snapshot')->assertOk();

        $this->assertStringNotContainsString('porch-light-on', $snapshot->getContent());
        $this->assertStringNotContainsString('password_encrypted', $snapshot->getContent());
        $members = collect($snapshot->json('members'))->keyBy('id');
        $this->assertTrue($members[$sarah->id]['can_reveal']);
        $this->assertFalse($members[$quiet->id]['can_reveal']);
    }

    public function test_members_are_not_even_told_whether_one_can_be_read(): void
    {
        Member::factory()->withLogin('porch-light-on')->create();

        $members = $this->asMember()->getJson('/api/snapshot')->assertOk()->json('members');

        foreach ($members as $member) {
            $this->assertArrayNotHasKey('can_reveal', $member);
            $this->assertArrayNotHasKey('has_login', $member);
        }
    }

    public function test_the_response_is_never_cached(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $this->asLeader()->postJson("/api/members/{$sarah->id}/password/reveal")
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_a_password_is_not_a_fillable_or_serialized_column(): void
    {
        $sarah = Member::factory()->withLogin('porch-light-on')->create();

        $this->assertArrayNotHasKey('password_encrypted', $sarah->fresh()->toArray());
        $this->assertFalse((new Member)->isFillable('password_encrypted'));
    }
}

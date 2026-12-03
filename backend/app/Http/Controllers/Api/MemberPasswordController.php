<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Member;
use App\Services\Logins;
use App\Services\Viewer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The Admin screen's two moves for getting someone in: read their password back, or give them a
 * new one. Both are POSTs so the service worker never saves a password in its offline copy of
 * the API, and both are leaders' work (route middleware, then the same policy as typing a password).
 */
class MemberPasswordController extends Controller
{
    /**
     * Their password, if it can be read: one set since passwords were kept (an older one is only
     * a hash, so it needs a new one first).
     */
    public function reveal(Request $request, Member $member, Logins $logins): JsonResponse
    {
        Viewer::from($request)->authorize('manageLogin', $member);

        $password = $logins->reveal($member);

        if ($password === null) {
            return response()->json(['message' => 'That password can’t be shown. Give them a new one instead.'], 404);
        }

        return response()->json(['password' => $password]);
    }

    /**
     * A new, generated password, returned once. Their other devices are signed out, but not this
     * one if it is their own.
     */
    public function reset(Request $request, Member $member, Logins $logins): JsonResponse
    {
        Viewer::from($request)->authorize('manageLogin', $member);

        $password = $logins->generatePassword($member);

        $logins->setPassword($member, $password);
        $logins->refreshSession($request, $member);

        return response()->json(['password' => $password]);
    }
}

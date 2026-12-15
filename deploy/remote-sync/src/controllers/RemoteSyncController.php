<?php

require_once dirname(__DIR__) . '/services/RemoteSyncPolicy.php';
require_once dirname(__DIR__) . '/services/RemoteSyncJobStore.php';
require_once dirname(__DIR__) . '/services/RemoteSyncProcess.php';
require_once dirname(__DIR__) . '/services/RemoteSyncSsh.php';

final class RemoteSyncController
{
    public static function preflight(): void
    {
        set_time_limit(240);
        $request = self::requestData();
        if (!self::requireSuperUser($request)) {
            return;
        }
        $normalized = RemoteSyncPolicy::normalizeInput($request);
        if ($normalized['errors']) {
            self::fail('REMOTE_SYNC_INPUT_INVALID', $normalized['errors']);
            return;
        }
        $input = $normalized['data'];
        if (self::isLocalTarget($input['remoteHost'])) {
            self::clearSecrets($input);
            self::fail('REMOTE_SYNC_LOCAL_TARGET_REJECTED');
            return;
        }

        try {
            $store = new RemoteSyncJobStore();
            if ($store->activeStatus()) {
                throw new RuntimeException('REMOTE_SYNC_ALREADY_RUNNING');
            }
            $result = RemoteSyncSsh::preflight($input, $store->root());
            self::ok([
                'remoteHost' => $result['remoteHost'],
                'fingerprint' => $result['fingerprint'],
                'remoteImagesSize' => $result['remoteImagesSize'],
            ], 'REMOTE_SYNC_PREFLIGHT_PASSED');
        } catch (Throwable $error) {
            self::fail(self::safeErrorCode($error));
        } finally {
            self::clearSecrets($input);
        }
    }

    public static function start(): void
    {
        set_time_limit(0);
        ignore_user_abort(true);
        $request = self::requestData();
        if (!self::requireSuperUser($request)) {
            return;
        }
        $normalized = RemoteSyncPolicy::normalizeInput($request);
        if ($normalized['errors']) {
            self::fail('REMOTE_SYNC_INPUT_INVALID', $normalized['errors']);
            return;
        }
        $input = $normalized['data'];
        if (self::isLocalTarget($input['remoteHost'])) {
            self::clearSecrets($input);
            self::fail('REMOTE_SYNC_LOCAL_TARGET_REJECTED');
            return;
        }

        try {
            $store = new RemoteSyncJobStore();
            $active = $store->activeStatus();
            if ($active) {
                self::fail('REMOTE_SYNC_ALREADY_RUNNING', RemoteSyncPolicy::publicStatus($active));
                return;
            }

            $preflight = RemoteSyncSsh::preflight($input, $store->root());
            if ($store->activeStatus()) {
                self::fail('REMOTE_SYNC_ALREADY_RUNNING');
                return;
            }
            $jobId = RemoteSyncPolicy::createJobId();
            $status = $store->writeStatus($jobId, [
                'jobId' => $jobId,
                'state' => 'queued',
                'phase' => 'queued',
                'progress' => 0,
                'message' => 'REMOTE_SYNC_QUEUED',
                'remoteHost' => $input['remoteHost'],
                'fingerprint' => $preflight['fingerprint'],
                'remoteImagesSize' => $preflight['remoteImagesSize'],
                'startedAt' => gmdate('c'),
            ]);

            self::finishAcceptedResponse($status);
            require_once dirname(__DIR__, 2) . '/scripts/remote-sync-worker.php';
            RemoteSyncWorker::run($jobId, $input);
        } catch (Throwable $error) {
            if (isset($store, $jobId) && $store instanceof RemoteSyncJobStore && is_string($jobId)) {
                $store->mergeStatus($jobId, [
                    'state' => 'failed',
                    'phase' => 'failed',
                    'progress' => 100,
                    'message' => self::safeErrorCode($error),
                    'errorCode' => self::safeErrorCode($error),
                    'finishedAt' => gmdate('c'),
                ]);
                return;
            }
            self::fail(self::safeErrorCode($error));
        } finally {
            self::clearSecrets($input);
        }
    }

    public static function status(): void
    {
        $request = self::requestData();
        if (!self::requireSuperUser($request)) {
            return;
        }
        try {
            $store = new RemoteSyncJobStore();
            $jobId = trim((string)($request['jobId'] ?? ''));
            if ($jobId !== '' && !RemoteSyncPolicy::isValidJobId($jobId)) {
                self::fail('REMOTE_SYNC_INVALID_JOB_ID');
                return;
            }
            $status = $jobId !== ''
                ? $store->readStatus($jobId)
                : ($store->activeStatus() ?: $store->latestStatus());
            if (!$status) {
                self::fail('REMOTE_SYNC_JOB_NOT_FOUND');
                return;
            }
            self::ok(RemoteSyncPolicy::publicStatus($status), 'REMOTE_SYNC_STATUS');
        } catch (Throwable $error) {
            self::fail(self::safeErrorCode($error));
        }
    }

    private static function requestData(): array
    {
        $data = Flight::request_data();
        return is_array($data) ? $data : [];
    }

    private static function requireSuperUser(array $request): bool
    {
        $token = function_exists('dcim_extract_token') ? dcim_extract_token($request) : '';
        $token = is_string($token) ? trim($token) : '';
        $user = $token !== '' && function_exists('dcim_auth_user_by_token')
            ? dcim_auth_user_by_token($token)
            : null;
        $isSuper = is_array($user) && (
            (int)($user['isSuper'] ?? 0) === 1
            || (int)($user['RoleId'] ?? 0) === 1
        );
        if (!$isSuper) {
            self::respond(300, 'REMOTE_SYNC_ADMIN_AUTH_REQUIRED', []);
            return false;
        }
        return true;
    }

    private static function isLocalTarget(string $remoteHost): bool
    {
        $candidates = [];
        foreach ([
            $_SERVER['SERVER_ADDR'] ?? '',
            $_SERVER['HTTP_HOST'] ?? '',
            gethostname() ?: '',
            gethostbyname(gethostname() ?: ''),
        ] as $candidate) {
            $candidate = strtolower(trim((string)$candidate));
            if ($candidate === '') {
                continue;
            }
            if ($candidate[0] === '[' && strpos($candidate, ']') !== false) {
                $candidate = trim(strtok($candidate, ']'), '[]');
            } else {
                $candidate = explode(':', $candidate)[0];
            }
            if ($candidate !== '') {
                $candidates[$candidate] = true;
            }
        }
        $resolvedRemote = gethostbyname($remoteHost);
        return isset($candidates[strtolower($remoteHost)])
            || ($resolvedRemote !== $remoteHost && isset($candidates[strtolower($resolvedRemote)]));
    }

    private static function finishAcceptedResponse(array $status): void
    {
        self::emitJson(100, 'REMOTE_SYNC_STARTED', RemoteSyncPolicy::publicStatus($status));
        if (function_exists('fastcgi_finish_request')) {
            fastcgi_finish_request();
            return;
        }
        @ob_flush();
        @flush();
    }

    private static function ok($data = [], string $message = 'success'): void
    {
        self::respond(100, $message, $data);
    }

    private static function fail(string $message, $data = []): void
    {
        self::respond(400, $message, $data);
    }

    private static function respond(int $code, string $message, $data): void
    {
        self::emitJson($code, $message, $data);
    }

    private static function emitJson(int $code, string $message, $data): void
    {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'code' => $code,
            'msg' => $message,
            'data' => $data,
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    private static function safeErrorCode(Throwable $error): string
    {
        $message = trim($error->getMessage());
        if (preg_match('/^REMOTE_SYNC_[A-Z0-9_:-]{1,160}$/', $message) === 1) {
            return $message;
        }
        return 'REMOTE_SYNC_UNEXPECTED_ERROR';
    }

    private static function clearSecrets(array &$input): void
    {
        foreach (['sshPassword', 'dbPassword'] as $key) {
            if (isset($input[$key]) && is_string($input[$key]) && function_exists('sodium_memzero')) {
                sodium_memzero($input[$key]);
            }
            $input[$key] = '';
        }
    }
}

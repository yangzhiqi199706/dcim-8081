<?php

final class RemoteSyncMaintenance
{
    private const STATUS_PATH = '/api/local/remoteSyncStatus';

    public static function register(): void
    {
        if (!class_exists('Flight')) {
            return;
        }
        Flight::before('start', static function (&$params, &$output): void {
            $uri = (string)($_SERVER['REQUEST_URI'] ?? '');
            if (!self::shouldBlock($uri, self::isActive())) {
                return;
            }
            http_response_code(503);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'code' => 400,
                'msg' => 'REMOTE_SYNC_MAINTENANCE',
                'data' => [],
            ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            exit;
        });
    }

    public static function shouldBlock(string $requestUri, bool $maintenanceActive): bool
    {
        if (!$maintenanceActive) {
            return false;
        }
        $path = parse_url($requestUri, PHP_URL_PATH);
        $path = is_string($path) ? rawurldecode($path) : '';
        if (strpos($path, '/index.php/') === 0) {
            $path = substr($path, strlen('/index.php'));
        }
        $path = '/' . ltrim(rtrim($path, '/'), '/');
        return $path !== self::STATUS_PATH;
    }

    public static function activate(string $jobId): void
    {
        if (!RemoteSyncPolicy::isValidJobId($jobId)) {
            throw new InvalidArgumentException('REMOTE_SYNC_INVALID_JOB_ID');
        }
        $path = self::markerPath();
        $directory = dirname($path);
        if (!is_dir($directory) && !@mkdir($directory, 0770, true) && !is_dir($directory)) {
            throw new RuntimeException('REMOTE_SYNC_MAINTENANCE_DIRECTORY_FAILED');
        }
        $payload = json_encode([
            'jobId' => $jobId,
            'startedAt' => gmdate('c'),
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $temporary = $path . '.tmp-' . bin2hex(random_bytes(4));
        if (!is_string($payload) || file_put_contents($temporary, $payload . PHP_EOL, LOCK_EX) === false) {
            throw new RuntimeException('REMOTE_SYNC_MAINTENANCE_WRITE_FAILED');
        }
        @chmod($temporary, 0660);
        if (!@rename($temporary, $path)) {
            @unlink($temporary);
            throw new RuntimeException('REMOTE_SYNC_MAINTENANCE_REPLACE_FAILED');
        }
    }

    public static function deactivate(): void
    {
        $path = self::markerPath();
        if (is_file($path) && !@unlink($path)) {
            throw new RuntimeException('REMOTE_SYNC_MAINTENANCE_CLEAR_FAILED');
        }
    }

    public static function isActive(): bool
    {
        return is_file(self::markerPath());
    }

    private static function markerPath(): string
    {
        $envRoot = getenv('VIBUILDER_SYNC_ROOT');
        $root = is_string($envRoot) && trim($envRoot) !== ''
            ? rtrim($envRoot, '/\\')
            : '/www/wwwroot/.vibuilder-sync';
        return $root . '/maintenance.json';
    }
}

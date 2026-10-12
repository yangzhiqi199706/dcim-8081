<?php

final class RemoteSyncJobStore
{
    private const ACTIVE_STATES = [
        'queued',
        'preflight',
        'preparing_remote',
        'stopping_service',
        'backing_up',
        'transferring',
        'validating',
        'restoring_database',
        'switching_images',
        'starting_service',
        'running',
        'rolling_back',
    ];

    private $root;

    public function __construct(?string $root = null)
    {
        $configured = $root;
        if ($configured === null || trim($configured) === '') {
            $envRoot = getenv('VIBUILDER_SYNC_ROOT');
            $configured = is_string($envRoot) && trim($envRoot) !== ''
                ? $envRoot
                : '/www/wwwroot/.vibuilder-sync';
        }
        $this->root = rtrim((string)$configured, '/\\');
        $this->ensureDirectory($this->root);
        $this->ensureDirectory($this->root . '/jobs');
        $this->ensureDirectory($this->root . '/backups');
    }

    public function root(): string
    {
        return $this->root;
    }

    public function jobDirectory(string $jobId): string
    {
        $this->assertJobId($jobId);
        $path = $this->root . '/jobs/' . $jobId;
        $this->ensureDirectory($path);
        return $path;
    }

    public function statusPath(string $jobId): string
    {
        return $this->jobDirectory($jobId) . '/status.json';
    }

    public function backupDirectory(string $jobId): string
    {
        $this->assertJobId($jobId);
        $path = $this->root . '/backups/' . $jobId;
        $this->ensureDirectory($path);
        return $path;
    }

    public function maintenancePath(): string
    {
        return $this->root . '/maintenance.json';
    }

    public function lockPath(): string
    {
        return $this->root . '/remote-sync.lock';
    }

    public function writeStatus(string $jobId, array $status): array
    {
        $this->assertJobId($jobId);
        $status['jobId'] = $jobId;
        $status['updatedAt'] = gmdate('c');
        $public = RemoteSyncPolicy::publicStatus($status);
        $json = json_encode($public, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        if (!is_string($json)) {
            throw new RuntimeException('REMOTE_SYNC_STATUS_ENCODE_FAILED');
        }
        $target = $this->statusPath($jobId);
        $temporary = $target . '.tmp-' . bin2hex(random_bytes(4));
        if (file_put_contents($temporary, $json . PHP_EOL, LOCK_EX) === false) {
            throw new RuntimeException('REMOTE_SYNC_STATUS_WRITE_FAILED');
        }
        @chmod($temporary, 0660);
        if (!@rename($temporary, $target)) {
            @unlink($temporary);
            throw new RuntimeException('REMOTE_SYNC_STATUS_REPLACE_FAILED');
        }
        return $public;
    }

    public function mergeStatus(string $jobId, array $changes): array
    {
        return $this->writeStatus($jobId, array_merge($this->readStatus($jobId) ?: [], $changes));
    }

    public function readStatus(string $jobId): ?array
    {
        if (!RemoteSyncPolicy::isValidJobId($jobId)) {
            return null;
        }
        $path = $this->root . '/jobs/' . $jobId . '/status.json';
        if (!is_file($path)) {
            return null;
        }
        $raw = file_get_contents($path);
        if (!is_string($raw) || trim($raw) === '') {
            return null;
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? RemoteSyncPolicy::publicStatus($decoded) : null;
    }

    public function latestStatus(): ?array
    {
        $candidates = $this->statusCandidates();
        if (!$candidates) {
            return null;
        }
        return $this->readStatus($candidates[0]['jobId']);
    }

    public function activeStatus(): ?array
    {
        foreach ($this->statusCandidates() as $candidate) {
            $status = $this->readStatus($candidate['jobId']);
            if ($status && in_array((string)($status['state'] ?? ''), self::ACTIVE_STATES, true)) {
                return $status;
            }
        }
        return null;
    }

    public function publicBackupPath(string $jobId): string
    {
        $path = $this->backupDirectory($jobId);
        $containerPrefix = '/www/wwwroot/';
        if (strpos($path, $containerPrefix) === 0) {
            return '/dcim/admin/' . substr($path, strlen($containerPrefix));
        }
        return $path;
    }

    private function statusCandidates(): array
    {
        $jobsDir = $this->root . '/jobs';
        $items = is_dir($jobsDir) ? scandir($jobsDir) : false;
        if (!is_array($items)) {
            return [];
        }
        $candidates = [];
        foreach ($items as $jobId) {
            if (!RemoteSyncPolicy::isValidJobId($jobId)) {
                continue;
            }
            $path = $jobsDir . '/' . $jobId . '/status.json';
            if (!is_file($path)) {
                continue;
            }
            $candidates[] = [
                'jobId' => $jobId,
                'mtime' => (int)(filemtime($path) ?: 0),
            ];
        }
        usort($candidates, static function (array $left, array $right): int {
            if ($left['mtime'] === $right['mtime']) {
                return strcmp($right['jobId'], $left['jobId']);
            }
            return $right['mtime'] <=> $left['mtime'];
        });
        return $candidates;
    }

    private function ensureDirectory(string $path): void
    {
        if (!is_dir($path) && !@mkdir($path, 0770, true) && !is_dir($path)) {
            throw new RuntimeException('REMOTE_SYNC_DIRECTORY_CREATE_FAILED');
        }
        @chmod($path, 0770);
    }

    private function assertJobId(string $jobId): void
    {
        if (!RemoteSyncPolicy::isValidJobId($jobId)) {
            throw new InvalidArgumentException('REMOTE_SYNC_INVALID_JOB_ID');
        }
    }
}

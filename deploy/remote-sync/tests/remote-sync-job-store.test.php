<?php

require_once dirname(__DIR__) . '/src/services/RemoteSyncPolicy.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncJobStore.php';

function storeAssertSame($expected, $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException($message . ': ' . var_export($actual, true));
    }
}

function removeTestTree(string $path): void
{
    if (!is_dir($path)) {
        return;
    }
    $iterator = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($path, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST
    );
    foreach ($iterator as $entry) {
        if ($entry->isDir()) {
            rmdir($entry->getPathname());
        } else {
            unlink($entry->getPathname());
        }
    }
    rmdir($path);
}

$root = sys_get_temp_dir() . '/vibuilder-remote-sync-test-' . bin2hex(random_bytes(4));
putenv('VIBUILDER_SYNC_ROOT=' . $root);

try {
    $store = new RemoteSyncJobStore();
    $firstJob = 'rs-20260815-123456-a1b2c3d4';
    $store->writeStatus($firstJob, [
        'jobId' => $firstJob,
        'state' => 'running',
        'phase' => 'transferring',
        'progress' => 35,
        'sshPassword' => 'system-secret',
        'dbPassword' => 'database-secret',
        'token' => 'login-token',
    ]);

    $raw = file_get_contents($store->statusPath($firstJob));
    storeAssertSame(false, strpos($raw, 'system-secret') !== false, 'SSH password must not be stored');
    storeAssertSame(false, strpos($raw, 'database-secret') !== false, 'database password must not be stored');
    storeAssertSame(false, strpos($raw, 'login-token') !== false, 'login token must not be stored');
    storeAssertSame($firstJob, $store->latestStatus()['jobId'] ?? '', 'latest job must be readable');
    storeAssertSame($firstJob, $store->activeStatus()['jobId'] ?? '', 'running job must be active');

    $store->mergeStatus($firstJob, ['state' => 'completed', 'phase' => 'completed', 'progress' => 100]);
    storeAssertSame(null, $store->activeStatus(), 'completed job must not be active');

    $secondJob = 'rs-20260815-123457-d4c3b2a1';
    $store->writeStatus($secondJob, [
        'jobId' => $secondJob,
        'state' => 'queued',
        'phase' => 'queued',
        'progress' => 0,
    ]);
    storeAssertSame($secondJob, $store->latestStatus()['jobId'] ?? '', 'newest job must be returned');
    storeAssertSame($secondJob, $store->activeStatus()['jobId'] ?? '', 'queued job must be active');
} finally {
    removeTestTree($root);
    putenv('VIBUILDER_SYNC_ROOT');
}

echo "remote sync job store tests passed\n";

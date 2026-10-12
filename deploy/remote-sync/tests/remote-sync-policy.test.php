<?php

require_once dirname(__DIR__) . '/src/services/RemoteSyncPolicy.php';

function assertSameValue($expected, $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException(
            $message . PHP_EOL
            . 'expected: ' . var_export($expected, true) . PHP_EOL
            . 'actual: ' . var_export($actual, true)
        );
    }
}

function assertTrueValue($actual, string $message): void
{
    assertSameValue(true, $actual, $message);
}

function assertFalseValue($actual, string $message): void
{
    assertSameValue(false, $actual, $message);
}

$validInput = [
    'remoteHost' => '192.168.0.60',
    'sshPort' => 22,
    'sshUser' => 'root',
    'sshPassword' => 'system-secret',
    'dbUser' => 'root',
    'dbPassword' => 'database-secret',
    'databaseName' => 'other',
    'imagesPath' => '/tmp/other',
];

assertSameValue('dcim', RemoteSyncPolicy::DATABASE_NAME, 'database target must be fixed');
assertSameValue(
    '/dcim/admin/localhost_8086/wwwroot/public/VIBuilder/Images/',
    RemoteSyncPolicy::REMOTE_IMAGES_PATH,
    'Images target must be fixed'
);
assertSameValue('192.168.0.60', RemoteSyncPolicy::normalizeHost('192.168.0.60'), 'IPv4 host is accepted');
assertSameValue('dcim-remote.local', RemoteSyncPolicy::normalizeHost('dcim-remote.local'), 'DNS host is accepted');

foreach (['127.0.0.1', 'localhost', '0.0.0.0', '::1', 'host;reboot', 'host name', '-proxy'] as $host) {
    assertSameValue('', RemoteSyncPolicy::normalizeHost($host), 'unsafe or local host must be rejected: ' . $host);
}

$normalized = RemoteSyncPolicy::normalizeInput($validInput);
assertSameValue([], $normalized['errors'], 'complete input must be valid');
assertSameValue('192.168.0.60', $normalized['data']['remoteHost'], 'remote host must be normalized');
assertFalseValue(array_key_exists('databaseName', $normalized['data']), 'database override must be discarded');
assertFalseValue(array_key_exists('imagesPath', $normalized['data']), 'Images override must be discarded');

$invalid = RemoteSyncPolicy::normalizeInput(array_merge($validInput, [
    'sshPort' => 70000,
    'sshUser' => 'root;id',
    'dbUser' => '',
]));
assertSameValue('invalid', $invalid['errors']['sshPort'] ?? '', 'invalid SSH port must fail');
assertSameValue('invalid', $invalid['errors']['sshUser'] ?? '', 'unsafe SSH user must fail');
assertSameValue('required', $invalid['errors']['dbUser'] ?? '', 'database user is required');

foreach (['Images', 'Images/', 'Images/page/a.txt', 'Images/uploads/x.png'] as $entry) {
    assertTrueValue(RemoteSyncPolicy::isSafeArchiveEntry($entry), 'safe archive entry must pass: ' . $entry);
}
foreach (['../etc/passwd', '/Images/a.png', 'Images/../../etc/passwd', 'Other/a.png', "Images/a\0.png"] as $entry) {
    assertFalseValue(RemoteSyncPolicy::isSafeArchiveEntry($entry), 'unsafe archive entry must fail: ' . $entry);
}

foreach (['-', 'd'] as $entryType) {
    assertTrueValue(RemoteSyncPolicy::isSafeArchiveEntryType($entryType), 'regular archive entry type must pass: ' . $entryType);
}
foreach (['l', 'h', 'p', 'b', 'c', 's', ''] as $entryType) {
    assertFalseValue(RemoteSyncPolicy::isSafeArchiveEntryType($entryType), 'special archive entry type must fail: ' . $entryType);
}

assertTrueValue(RemoteSyncPolicy::isValidJobId('rs-20260815-123456-a1b2c3d4'), 'generated job ID must pass');
assertFalseValue(RemoteSyncPolicy::isValidJobId('../../etc/passwd'), 'path-like job ID must fail');

$publicStatus = RemoteSyncPolicy::publicStatus([
    'jobId' => 'rs-20260815-123456-a1b2c3d4',
    'state' => 'running',
    'phase' => 'transferring',
    'progress' => 35,
    'message' => 'transfer in progress',
    'backupPath' => '/dcim/admin/.vibuilder-sync/backups/job',
    'sshPassword' => 'system-secret',
    'dbPassword' => 'database-secret',
    'token' => 'login-token',
    'credentials' => ['sshPassword' => 'nested-secret'],
]);
assertSameValue([
    'jobId' => 'rs-20260815-123456-a1b2c3d4',
    'state' => 'running',
    'phase' => 'transferring',
    'progress' => 35,
    'message' => 'transfer in progress',
    'backupPath' => '/dcim/admin/.vibuilder-sync/backups/job',
], $publicStatus, 'public status must use an explicit allowlist');

echo "remote sync policy tests passed\n";

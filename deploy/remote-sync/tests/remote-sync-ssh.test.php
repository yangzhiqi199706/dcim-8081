<?php

require_once dirname(__DIR__) . '/src/services/RemoteSyncPolicy.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncProcess.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncSsh.php';

function sshAssertSame($expected, $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException($message . ': ' . var_export($actual, true));
    }
}

$input = RemoteSyncPolicy::normalizeInput([
    'remoteHost' => '192.168.0.60',
    'sshPort' => 22,
    'sshUser' => 'root',
    'sshPassword' => 'system-secret',
    'dbUser' => 'root',
    'dbPassword' => 'database-secret',
])['data'];

$sshCommand = RemoteSyncSsh::buildSshCommand($input, '/tmp/known-hosts');
$commandText = json_encode($sshCommand);
sshAssertSame(false, strpos($commandText, 'system-secret') !== false, 'SSH password must not enter command arguments');
sshAssertSame(false, strpos($commandText, 'database-secret') !== false, 'database password must not enter command arguments');
sshAssertSame(true, in_array('192.168.0.60', $sshCommand, true), 'validated host must be a discrete argument');

$environment = RemoteSyncSsh::buildSecretEnvironment($input, 'remote script body');
sshAssertSame('system-secret', $environment['SYNC_SSH_PASSWORD'] ?? '', 'SSH password is passed through process memory');
sshAssertSame('remote script body', $environment['SYNC_REMOTE_SCRIPT'] ?? '', 'remote script is passed through process memory');

$expectScript = RemoteSyncSsh::sshExpectScript();
sshAssertSame(false, strpos($expectScript, 'system-secret') !== false, 'Expect script must be credential agnostic');
sshAssertSame(true, strpos($expectScript, 'SYNC_SSH_PASSWORD') !== false, 'Expect script must read the in-memory password');
sshAssertSame(true, strpos($expectScript, 'SYNC_REMOTE_SCRIPT') !== false, 'Expect script must stream the remote script after authentication');
sshAssertSame(true, strpos($expectScript, 'StrictHostKeyChecking=ask') !== false, 'OpenSSH 7.4 must use the supported ask mode');
sshAssertSame(false, strpos($expectScript, 'StrictHostKeyChecking=accept-new') !== false, 'OpenSSH 7.4 must not receive accept-new');

$snapshotScript = RemoteSyncSsh::buildRemoteSnapshotScript('rs-20260815-123456-a1b2c3d4', $input);
sshAssertSame(true, strpos($snapshotScript, RemoteSyncPolicy::REMOTE_IMAGES_PATH) !== false, 'snapshot uses the fixed Images path');
sshAssertSame(true, strpos($snapshotScript, RemoteSyncPolicy::DATABASE_NAME) !== false, 'snapshot uses the fixed database');

$rejected = false;
try {
    RemoteSyncSsh::buildRemoteSnapshotScript('../../etc/passwd', $input);
} catch (InvalidArgumentException $error) {
    $rejected = true;
}
sshAssertSame(true, $rejected, 'unsafe job ID must be rejected before building a remote script');

echo "remote sync SSH tests passed\n";

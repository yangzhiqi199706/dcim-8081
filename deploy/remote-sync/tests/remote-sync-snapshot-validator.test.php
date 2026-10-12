<?php

require_once dirname(__DIR__) . '/src/services/RemoteSyncPolicy.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncProcess.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncSnapshotValidator.php';

function validatorAssertSame($expected, $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException($message . ': ' . var_export($actual, true));
    }
}

function validatorRemoveTree(string $path): void
{
    if (!is_dir($path)) return;
    $items = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($path, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST
    );
    foreach ($items as $item) {
        $item->isDir() ? rmdir($item->getPathname()) : unlink($item->getPathname());
    }
    rmdir($path);
}

$root = sys_get_temp_dir() . '/vibuilder-snapshot-test-' . bin2hex(random_bytes(4));
mkdir($root . '/source/Images/page', 0770, true);
file_put_contents($root . '/source/Images/page/example.txt', 'page-data');
file_put_contents($root . '/dcim.sql', "-- MySQL dump 10.13\nCREATE TABLE example (id int);\n");

$archiveResult = RemoteSyncProcess::run([
    'tar',
    '-czf',
    $root . '/Images.tar.gz',
    '-C',
    $root . '/source',
    'Images',
]);
if ($archiveResult['exitCode'] !== 0) {
    throw new RuntimeException('test archive creation failed: ' . $archiveResult['stderr']);
}

file_put_contents(
    $root . '/SHA256SUMS',
    hash_file('sha256', $root . '/dcim.sql') . "  dcim.sql\n"
    . hash_file('sha256', $root . '/Images.tar.gz') . "  Images.tar.gz\n"
);

try {
    $summary = RemoteSyncSnapshotValidator::validate($root);
    validatorAssertSame(true, $summary['valid'], 'complete snapshot must validate');
    validatorAssertSame(2, $summary['fileCount'], 'both snapshot files must be checksummed');
    validatorAssertSame(true, $summary['archiveEntryCount'] >= 1, 'Images archive must contain entries');

    file_put_contents($root . '/dcim.sql', "-- modified\n", FILE_APPEND);
    $checksumRejected = false;
    try {
        RemoteSyncSnapshotValidator::validate($root);
    } catch (RuntimeException $error) {
        $checksumRejected = $error->getMessage() === 'REMOTE_SYNC_CHECKSUM_MISMATCH';
    }
    validatorAssertSame(true, $checksumRejected, 'modified SQL dump must fail checksum validation');
} finally {
    validatorRemoveTree($root);
}

echo "remote sync snapshot validator tests passed\n";

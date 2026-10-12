<?php

final class RemoteSyncSnapshotValidator
{
    private const REQUIRED_FILES = ['dcim.sql', 'Images.tar.gz'];

    public static function validate(string $directory): array
    {
        $root = rtrim($directory, '/\\');
        if (!is_dir($root)) {
            throw new RuntimeException('REMOTE_SYNC_SNAPSHOT_DIRECTORY_MISSING');
        }
        $manifestPath = $root . '/SHA256SUMS';
        if (!is_file($manifestPath)) {
            throw new RuntimeException('REMOTE_SYNC_CHECKSUM_MANIFEST_MISSING');
        }

        $checksums = self::readChecksums($manifestPath);
        foreach (self::REQUIRED_FILES as $fileName) {
            if (!isset($checksums[$fileName])) {
                throw new RuntimeException('REMOTE_SYNC_CHECKSUM_ENTRY_MISSING');
            }
            $path = $root . '/' . $fileName;
            if (!is_file($path) || filesize($path) <= 0) {
                throw new RuntimeException('REMOTE_SYNC_SNAPSHOT_FILE_MISSING');
            }
            $actual = hash_file('sha256', $path);
            if (!is_string($actual) || !hash_equals($checksums[$fileName], strtolower($actual))) {
                throw new RuntimeException('REMOTE_SYNC_CHECKSUM_MISMATCH');
            }
        }

        self::validateDatabaseDump($root . '/dcim.sql');
        $archiveEntryCount = self::validateArchive($root . '/Images.tar.gz');

        return [
            'valid' => true,
            'fileCount' => count(self::REQUIRED_FILES),
            'archiveEntryCount' => $archiveEntryCount,
            'databaseBytes' => (int)filesize($root . '/dcim.sql'),
            'imagesArchiveBytes' => (int)filesize($root . '/Images.tar.gz'),
        ];
    }

    private static function readChecksums(string $manifestPath): array
    {
        $lines = file($manifestPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            throw new RuntimeException('REMOTE_SYNC_CHECKSUM_MANIFEST_INVALID');
        }
        $result = [];
        foreach ($lines as $line) {
            if (preg_match('/^([a-fA-F0-9]{64})[ \t]+\*?(dcim\.sql|Images\.tar\.gz)$/', trim($line), $matches) !== 1) {
                throw new RuntimeException('REMOTE_SYNC_CHECKSUM_MANIFEST_INVALID');
            }
            $fileName = $matches[2];
            if (!in_array($fileName, self::REQUIRED_FILES, true) || isset($result[$fileName])) {
                throw new RuntimeException('REMOTE_SYNC_CHECKSUM_MANIFEST_INVALID');
            }
            $result[$fileName] = strtolower($matches[1]);
        }
        if (count($result) !== count(self::REQUIRED_FILES)) {
            throw new RuntimeException('REMOTE_SYNC_CHECKSUM_MANIFEST_INVALID');
        }
        return $result;
    }

    private static function validateDatabaseDump(string $dumpPath): void
    {
        $stream = fopen($dumpPath, 'rb');
        if (!is_resource($stream)) {
            throw new RuntimeException('REMOTE_SYNC_DATABASE_DUMP_INVALID');
        }
        $header = fread($stream, 8192);
        fclose($stream);
        if (!is_string($header) || strpos($header, '-- MySQL dump') === false) {
            throw new RuntimeException('REMOTE_SYNC_DATABASE_DUMP_INVALID');
        }
    }

    private static function validateArchive(string $archivePath): int
    {
        $tar = DIRECTORY_SEPARATOR === '\\' ? 'tar' : '/usr/bin/tar';
        $list = RemoteSyncProcess::run([$tar, '-tzf', $archivePath], ['timeout' => 300]);
        if ($list['exitCode'] !== 0) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_ARCHIVE_INVALID');
        }
        $entries = array_values(array_filter(preg_split('/\r?\n/', $list['stdout']), static function ($entry) {
            return trim((string)$entry) !== '';
        }));
        if (!$entries) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_ARCHIVE_EMPTY');
        }
        foreach ($entries as $entry) {
            if (!RemoteSyncPolicy::isSafeArchiveEntry(trim((string)$entry))) {
                throw new RuntimeException('REMOTE_SYNC_IMAGES_ARCHIVE_UNSAFE');
            }
        }

        $verbose = RemoteSyncProcess::run([$tar, '-tvzf', $archivePath], ['timeout' => 300]);
        if ($verbose['exitCode'] !== 0) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_ARCHIVE_INVALID');
        }
        foreach (preg_split('/\r?\n/', $verbose['stdout']) as $line) {
            $trimmedLine = ltrim((string)$line);
            if ($trimmedLine === '') {
                continue;
            }
            $type = substr($trimmedLine, 0, 1);
            if (!RemoteSyncPolicy::isSafeArchiveEntryType($type)) {
                throw new RuntimeException('REMOTE_SYNC_IMAGES_ARCHIVE_LINK_REJECTED');
            }
        }
        return count($entries);
    }
}

<?php

final class RemoteSyncPolicy
{
    public const DATABASE_NAME = 'dcim';
    public const REMOTE_IMAGES_PATH = '/dcim/admin/localhost_8086/wwwroot/public/VIBuilder/Images/';

    private const PUBLIC_STATUS_FIELDS = [
        'jobId',
        'state',
        'phase',
        'progress',
        'message',
        'backupPath',
        'remoteHost',
        'fingerprint',
        'remoteImagesSize',
        'startedAt',
        'updatedAt',
        'finishedAt',
        'errorCode',
        'rollbackMessage',
        'serviceWasActive',
    ];

    public static function normalizeHost($rawHost): string
    {
        $host = strtolower(trim((string)$rawHost));
        if ($host === '' || in_array($host, ['localhost', '127.0.0.1', '0.0.0.0', '::1'], true)) {
            return '';
        }
        if (strlen($host) > 253 || strpos($host, '..') !== false) {
            return '';
        }
        if (preg_match('/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/', $host) !== 1) {
            return '';
        }
        return $host;
    }

    public static function normalizeInput(array $input): array
    {
        $errors = [];
        $host = self::normalizeHost($input['remoteHost'] ?? '');
        $port = filter_var($input['sshPort'] ?? null, FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 1, 'max_range' => 65535],
        ]);
        $sshUser = trim((string)($input['sshUser'] ?? ''));
        $sshPassword = (string)($input['sshPassword'] ?? '');
        $dbUser = trim((string)($input['dbUser'] ?? ''));
        $dbPassword = (string)($input['dbPassword'] ?? '');

        if ($host === '') {
            $errors['remoteHost'] = trim((string)($input['remoteHost'] ?? '')) === '' ? 'required' : 'invalid';
        }
        if ($port === false) {
            $errors['sshPort'] = 'invalid';
        }
        if ($sshUser === '') {
            $errors['sshUser'] = 'required';
        } elseif (!self::isSafeAccountName($sshUser)) {
            $errors['sshUser'] = 'invalid';
        }
        if ($sshPassword === '') {
            $errors['sshPassword'] = 'required';
        }
        if ($dbUser === '') {
            $errors['dbUser'] = 'required';
        } elseif (!self::isSafeAccountName($dbUser)) {
            $errors['dbUser'] = 'invalid';
        }
        if ($dbPassword === '') {
            $errors['dbPassword'] = 'required';
        }

        return [
            'errors' => $errors,
            'data' => [
                'remoteHost' => $host,
                'sshPort' => $port === false ? 0 : (int)$port,
                'sshUser' => $sshUser,
                'sshPassword' => $sshPassword,
                'dbUser' => $dbUser,
                'dbPassword' => $dbPassword,
            ],
        ];
    }

    public static function isSafeArchiveEntry($rawEntry): bool
    {
        $entry = str_replace('\\', '/', (string)$rawEntry);
        if ($entry === '' || strpos($entry, "\0") !== false || substr($entry, 0, 1) === '/') {
            return false;
        }
        $parts = explode('/', rtrim($entry, '/'));
        if (!$parts || $parts[0] !== 'Images') {
            return false;
        }
        foreach ($parts as $part) {
            if ($part === '' || $part === '.' || $part === '..') {
                return false;
            }
        }
        return true;
    }

    public static function isSafeArchiveEntryType($rawType): bool
    {
        return in_array((string)$rawType, ['-', 'd'], true);
    }

    public static function isValidJobId($jobId): bool
    {
        return preg_match('/^rs-[0-9]{8}-[0-9]{6}-[a-f0-9]{8}$/', (string)$jobId) === 1;
    }

    public static function createJobId(): string
    {
        return 'rs-' . date('Ymd-His') . '-' . bin2hex(random_bytes(4));
    }

    public static function publicStatus(array $status): array
    {
        $result = [];
        foreach (self::PUBLIC_STATUS_FIELDS as $field) {
            if (!array_key_exists($field, $status)) {
                continue;
            }
            $value = $status[$field];
            if (is_string($value)) {
                $value = self::cleanPublicText($value);
            }
            $result[$field] = $value;
        }
        return $result;
    }

    private static function isSafeAccountName(string $value): bool
    {
        return strlen($value) <= 128 && preg_match('/^[A-Za-z0-9_][A-Za-z0-9_.@-]*$/', $value) === 1;
    }

    private static function cleanPublicText(string $value): string
    {
        $cleaned = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $value);
        if (!is_string($cleaned)) {
            return '';
        }
        return strlen($cleaned) > 2048 ? substr($cleaned, 0, 2048) : $cleaned;
    }
}

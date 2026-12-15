<?php

final class RemoteSyncSsh
{
    public static function buildSshCommand(array $input, string $knownHostsPath): array
    {
        return [
            '/usr/bin/expect',
            '-c',
            self::sshExpectScript(),
            '--',
            $input['remoteHost'],
            (string)$input['sshPort'],
            $input['sshUser'],
            $knownHostsPath,
        ];
    }

    public static function buildSecretEnvironment(array $input, string $remoteScript): array
    {
        return [
            'SYNC_SSH_PASSWORD' => (string)$input['sshPassword'],
            'SYNC_REMOTE_SCRIPT' => $remoteScript,
            'LANG' => 'C',
            'LC_ALL' => 'C',
        ];
    }

    public static function sshExpectScript(): string
    {
        return <<<'EXPECT'
set timeout 180
set host [lindex $argv 0]
set port [lindex $argv 1]
set user [lindex $argv 2]
set knownHosts [lindex $argv 3]
set passwordPrompts 0
set scriptSent 0
log_user 0
spawn -noecho /usr/bin/ssh -T -p $port -o BatchMode=no -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 -o StrictHostKeyChecking=ask -o UserKnownHostsFile=$knownHosts -- "$user@$host" "printf '__VIBUILDER_SYNC_READY__\\n'; exec /bin/bash -s"
expect {
    -re {(?i)are you sure you want to continue connecting} {
        send -- "yes\r"
        exp_continue
    }
    -re {(?i)password:} {
        incr passwordPrompts
        if {$passwordPrompts > 1} {
            exit 41
        }
        send -- "$env(SYNC_SSH_PASSWORD)\r"
        exp_continue
    }
    -re {(?i)permission denied} {
        exit 41
    }
    -re {__VIBUILDER_SYNC_READY__\r?\n} {
        if {!$scriptSent} {
            set scriptSent 1
            log_user 1
            send -- "$env(SYNC_REMOTE_SCRIPT)\nexit\n"
        }
        exp_continue
    }
    timeout {
        exit 42
    }
    eof {
        set waitResult [wait]
        exit [lindex $waitResult 3]
    }
}
EXPECT;
    }

    public static function rsyncExpectScript(): string
    {
        return <<<'EXPECT'
set timeout 1800
set host [lindex $argv 0]
set port [lindex $argv 1]
set user [lindex $argv 2]
set knownHosts [lindex $argv 3]
set remoteDir [lindex $argv 4]
set localDir [lindex $argv 5]
set passwordPrompts 0
set sshCommand "/usr/bin/ssh -p $port -o BatchMode=no -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$knownHosts"
log_user 1
spawn -noecho /usr/bin/rsync -a --partial -e $sshCommand -- "$user@$host:$remoteDir/" "$localDir/"
expect {
    -re {(?i)password:} {
        incr passwordPrompts
        if {$passwordPrompts > 1} {
            exit 41
        }
        send -- "$env(SYNC_SSH_PASSWORD)\r"
        exp_continue
    }
    -re {(?i)permission denied} {
        exit 41
    }
    timeout {
        exit 42
    }
    eof {
        set waitResult [wait]
        exit [lindex $waitResult 3]
    }
}
EXPECT;
    }

    public static function knownHostsPath(string $runtimeRoot, array $input): string
    {
        $directory = rtrim($runtimeRoot, '/\\') . '/known_hosts';
        if (!is_dir($directory) && !@mkdir($directory, 0770, true) && !is_dir($directory)) {
            throw new RuntimeException('REMOTE_SYNC_KNOWN_HOSTS_DIRECTORY_FAILED');
        }
        @chmod($directory, 0770);
        $key = hash('sha256', $input['remoteHost'] . ':' . $input['sshPort']);
        return $directory . '/' . $key;
    }

    public static function preflight(array $input, string $runtimeRoot): array
    {
        self::requireLocalTools();
        $knownHosts = self::knownHostsPath($runtimeRoot, $input);
        $result = self::runScript($input, $knownHosts, self::buildRemotePreflightScript($input), 180);
        if ($result['exitCode'] !== 0) {
            throw new RuntimeException(self::processErrorCode($result, 'REMOTE_SYNC_PREFLIGHT_FAILED'));
        }
        $values = self::parseKeyValues($result['stdout']);
        if (($values['REMOTE_OK'] ?? '') !== '1') {
            throw new RuntimeException('REMOTE_SYNC_PREFLIGHT_INCOMPLETE');
        }
        $fingerprint = self::readFingerprint($knownHosts);
        return [
            'remoteHost' => $input['remoteHost'],
            'fingerprint' => $fingerprint,
            'remoteImagesSize' => self::formatBytes((int)($values['REMOTE_IMAGES_BYTES'] ?? 0)),
            'remoteImagesBytes' => (int)($values['REMOTE_IMAGES_BYTES'] ?? 0),
            'remoteAvailableKb' => (int)($values['REMOTE_AVAILABLE_KB'] ?? 0),
            'knownHostsPath' => $knownHosts,
        ];
    }

    public static function prepareSnapshot(string $jobId, array $input, string $runtimeRoot): array
    {
        $knownHosts = self::knownHostsPath($runtimeRoot, $input);
        $result = self::runScript($input, $knownHosts, self::buildRemoteSnapshotScript($jobId, $input), 1800);
        if ($result['exitCode'] !== 0) {
            throw new RuntimeException(self::processErrorCode($result, 'REMOTE_SYNC_REMOTE_SNAPSHOT_FAILED'));
        }
        $values = self::parseKeyValues($result['stdout']);
        if (($values['SNAPSHOT_OK'] ?? '') !== '1') {
            throw new RuntimeException('REMOTE_SYNC_REMOTE_SNAPSHOT_INCOMPLETE');
        }
        return [
            'remoteDirectory' => '/tmp/vibuilder-sync-' . $jobId,
            'databaseBytes' => (int)($values['DATABASE_BYTES'] ?? 0),
            'imagesArchiveBytes' => (int)($values['IMAGES_ARCHIVE_BYTES'] ?? 0),
            'knownHostsPath' => $knownHosts,
        ];
    }

    public static function transferSnapshot(string $jobId, array $input, string $runtimeRoot, string $localDirectory): void
    {
        if (!RemoteSyncPolicy::isValidJobId($jobId)) {
            throw new InvalidArgumentException('REMOTE_SYNC_INVALID_JOB_ID');
        }
        if (!is_dir($localDirectory) && !@mkdir($localDirectory, 0770, true) && !is_dir($localDirectory)) {
            throw new RuntimeException('REMOTE_SYNC_STAGING_DIRECTORY_FAILED');
        }
        $knownHosts = self::knownHostsPath($runtimeRoot, $input);
        $command = [
            '/usr/bin/expect',
            '-c',
            self::rsyncExpectScript(),
            '--',
            $input['remoteHost'],
            (string)$input['sshPort'],
            $input['sshUser'],
            $knownHosts,
            '/tmp/vibuilder-sync-' . $jobId,
            $localDirectory,
        ];
        $result = RemoteSyncProcess::run($command, [
            'env' => [
                'SYNC_SSH_PASSWORD' => (string)$input['sshPassword'],
                'LANG' => 'C',
                'LC_ALL' => 'C',
            ],
            'timeout' => 1800,
        ]);
        if ($result['exitCode'] !== 0) {
            throw new RuntimeException(self::processErrorCode($result, 'REMOTE_SYNC_TRANSFER_FAILED'));
        }
    }

    public static function cleanupSnapshot(string $jobId, array $input, string $runtimeRoot): void
    {
        if (!RemoteSyncPolicy::isValidJobId($jobId)) {
            return;
        }
        $knownHosts = self::knownHostsPath($runtimeRoot, $input);
        $remoteDirectory = '/tmp/vibuilder-sync-' . $jobId;
        $script = "set -eu\n"
            . "REMOTE_DIR='" . $remoteDirectory . "'\n"
            . "case \"\$REMOTE_DIR\" in /tmp/vibuilder-sync-rs-*) ;; *) exit 64 ;; esac\n"
            . "rm -rf -- \"\$REMOTE_DIR\"\n";
        self::runScript($input, $knownHosts, $script, 120);
    }

    public static function buildRemotePreflightScript(array $input): string
    {
        return self::remoteDatabasePreamble($input, 'preflight')
            . "IMAGES='" . RemoteSyncPolicy::REMOTE_IMAGES_PATH . "'\n"
            . "test -d \"\$IMAGES\"\n"
            . "test -r \"\$IMAGES\"\n"
            . "command -v docker >/dev/null\n"
            . "command -v rsync >/dev/null\n"
            . "command -v tar >/dev/null\n"
            . "command -v sha256sum >/dev/null\n"
            . "docker inspect dcim >/dev/null\n"
            . "docker exec dcim test -x /usr/bin/mysqldump\n"
            . "docker exec dcim /usr/bin/mysql --defaults-extra-file=\"\$SYNC_CNF\" -N -B -e 'SELECT 1' " . RemoteSyncPolicy::DATABASE_NAME . " | grep -qx '1'\n"
            . "printf 'REMOTE_IMAGES_BYTES=%s\\n' \"\$(du -sb \"\$IMAGES\" | awk '{print \$1}')\"\n"
            . "printf 'REMOTE_AVAILABLE_KB=%s\\n' \"\$(df -Pk \"\$IMAGES\" | awk 'NR==2 {print \$4}')\"\n"
            . "printf 'REMOTE_OK=1\\n'\n";
    }

    public static function buildRemoteSnapshotScript(string $jobId, array $input): string
    {
        if (!RemoteSyncPolicy::isValidJobId($jobId)) {
            throw new InvalidArgumentException('REMOTE_SYNC_INVALID_JOB_ID');
        }
        $remoteDirectory = '/tmp/vibuilder-sync-' . $jobId;
        return self::remoteDatabasePreamble($input, $jobId)
            . "REMOTE_DIR='" . $remoteDirectory . "'\n"
            . "IMAGES='" . RemoteSyncPolicy::REMOTE_IMAGES_PATH . "'\n"
            . "test -d \"\$IMAGES\"\n"
            . "mkdir -p -m 700 \"\$REMOTE_DIR\"\n"
            . "find \"\$REMOTE_DIR\" -mindepth 1 -maxdepth 1 -delete\n"
            . "docker exec dcim /usr/bin/mysqldump --defaults-extra-file=\"\$SYNC_CNF\" --single-transaction --quick --routines --triggers --events --hex-blob --set-gtid-purged=OFF " . RemoteSyncPolicy::DATABASE_NAME . " > \"\$REMOTE_DIR/dcim.sql\"\n"
            . "test -s \"\$REMOTE_DIR/dcim.sql\"\n"
            . "tar -C \"\$(dirname \"\$IMAGES\")\" -czf \"\$REMOTE_DIR/Images.tar.gz\" Images\n"
            . "test -s \"\$REMOTE_DIR/Images.tar.gz\"\n"
            . "(cd \"\$REMOTE_DIR\" && sha256sum dcim.sql Images.tar.gz > SHA256SUMS)\n"
            . "printf 'DATABASE_BYTES=%s\\n' \"\$(stat -c %s \"\$REMOTE_DIR/dcim.sql\")\"\n"
            . "printf 'IMAGES_ARCHIVE_BYTES=%s\\n' \"\$(stat -c %s \"\$REMOTE_DIR/Images.tar.gz\")\"\n"
            . "printf 'SNAPSHOT_OK=1\\n'\n";
    }

    private static function remoteDatabasePreamble(array $input, string $suffix): string
    {
        $safeSuffix = preg_replace('/[^A-Za-z0-9_-]/', '', $suffix);
        $userBase64 = base64_encode((string)$input['dbUser']);
        $passwordBase64 = base64_encode((string)$input['dbPassword']);
        return "set -eu\n"
            . "umask 077\n"
            . "SYNC_CNF='/tmp/vibuilder-sync-" . $safeSuffix . ".cnf'\n"
            . "cleanup_credentials() { docker exec dcim rm -f \"\$SYNC_CNF\" >/dev/null 2>&1 || true; }\n"
            . "trap cleanup_credentials EXIT HUP INT TERM\n"
            . "DB_USER_B64='" . $userBase64 . "'\n"
            . "DB_PASSWORD_B64='" . $passwordBase64 . "'\n"
            . "{ printf '[client]\\nuser='; printf '%s' \"\$DB_USER_B64\" | base64 -d; printf '\\npassword='; printf '%s' \"\$DB_PASSWORD_B64\" | base64 -d; printf '\\nhost=127.0.0.1\\nport=3306\\n'; } | docker exec -i dcim /bin/sh -c 'umask 077; cat > \"\$1\"' _ \"\$SYNC_CNF\"\n";
    }

    private static function runScript(array $input, string $knownHosts, string $script, int $timeout): array
    {
        return RemoteSyncProcess::run(self::buildSshCommand($input, $knownHosts), [
            'env' => self::buildSecretEnvironment($input, $script),
            'timeout' => $timeout,
        ]);
    }

    private static function readFingerprint(string $knownHostsPath): string
    {
        $result = RemoteSyncProcess::run([
            '/usr/bin/ssh-keygen',
            '-lf',
            $knownHostsPath,
            '-E',
            'sha256',
        ], ['timeout' => 30]);
        if ($result['exitCode'] !== 0) {
            throw new RuntimeException('REMOTE_SYNC_HOST_FINGERPRINT_FAILED');
        }
        $line = trim(strtok($result['stdout'], "\r\n") ?: '');
        $parts = preg_split('/\s+/', $line);
        return is_array($parts) && isset($parts[1]) ? (string)$parts[1] : $line;
    }

    private static function requireLocalTools(): void
    {
        foreach (['/usr/bin/expect', '/usr/bin/rsync', '/usr/bin/ssh', '/usr/bin/ssh-keygen'] as $tool) {
            if (!is_executable($tool)) {
                throw new RuntimeException('REMOTE_SYNC_LOCAL_TOOL_MISSING:' . basename($tool));
            }
        }
    }

    private static function parseKeyValues(string $output): array
    {
        $values = [];
        foreach (preg_split('/\r?\n/', $output) as $line) {
            if (preg_match('/^([A-Z_]+)=(.*)$/', trim($line), $matches) === 1) {
                $values[$matches[1]] = trim($matches[2]);
            }
        }
        return $values;
    }

    private static function processErrorCode(array $result, string $fallback): string
    {
        if (!empty($result['timedOut']) || (int)($result['exitCode'] ?? 0) === 42) {
            return 'REMOTE_SYNC_CONNECTION_TIMEOUT';
        }
        if ((int)($result['exitCode'] ?? 0) === 41) {
            return 'REMOTE_SYNC_SSH_AUTH_FAILED';
        }
        $error = trim((string)($result['stderr'] ?? ''));
        if (stripos($error, 'host key verification failed') !== false || stripos($error, 'remote host identification has changed') !== false) {
            return 'REMOTE_SYNC_HOST_KEY_CHANGED';
        }
        return $fallback;
    }

    private static function formatBytes(int $bytes): string
    {
        if ($bytes < 1024) {
            return $bytes . ' B';
        }
        $units = ['KB', 'MB', 'GB', 'TB'];
        $value = $bytes / 1024;
        foreach ($units as $unit) {
            if ($value < 1024 || $unit === 'TB') {
                return number_format($value, 1, '.', '') . ' ' . $unit;
            }
            $value /= 1024;
        }
        return $bytes . ' B';
    }
}

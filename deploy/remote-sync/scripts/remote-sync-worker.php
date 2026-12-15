<?php

require_once dirname(__DIR__) . '/src/services/RemoteSyncPolicy.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncJobStore.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncProcess.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncSsh.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncSnapshotValidator.php';
require_once dirname(__DIR__) . '/src/services/RemoteSyncMaintenance.php';

final class RemoteSyncWorker
{
    private $store;
    private $jobId;
    private $input;
    private $appRoot;
    private $workspace;
    private $backupDirectory;
    private $imagesDirectory;
    private $rollbackImagesDirectory;
    private $databaseConfig;
    private $serviceWasActive = false;
    private $serviceStateKnown = false;
    private $maintenanceActive = false;
    private $localBackupReady = false;
    private $databaseChanged = false;
    private $imagesSwapped = false;

    public static function run(string $jobId, array $input): void
    {
        $worker = new self($jobId, $input);
        $worker->execute();
    }

    private function __construct(string $jobId, array $input)
    {
        if (!RemoteSyncPolicy::isValidJobId($jobId)) {
            throw new InvalidArgumentException('REMOTE_SYNC_INVALID_JOB_ID');
        }
        $this->store = new RemoteSyncJobStore();
        $this->jobId = $jobId;
        $this->input = $input;
        $configuredRoot = getenv('VIBUILDER_APP_ROOT');
        $this->appRoot = is_string($configuredRoot) && trim($configuredRoot) !== ''
            ? rtrim($configuredRoot, '/\\')
            : dirname(__DIR__);
        $this->workspace = $this->store->jobDirectory($jobId) . '/staging';
        $this->backupDirectory = $this->store->backupDirectory($jobId);
        $this->imagesDirectory = $this->appRoot . '/public/VIBuilder/Images';
        $this->rollbackImagesDirectory = $this->appRoot . '/public/VIBuilder/.Images-rollback-' . $jobId;
    }

    private function execute(): void
    {
        $lock = fopen($this->store->lockPath(), 'c+');
        if (!is_resource($lock) || !flock($lock, LOCK_EX | LOCK_NB)) {
            $this->status('failed', 'failed', 0, 'REMOTE_SYNC_ALREADY_RUNNING', [
                'errorCode' => 'REMOTE_SYNC_ALREADY_RUNNING',
                'finishedAt' => gmdate('c'),
            ]);
            return;
        }

        try {
            $this->prepareDirectories();
            $this->databaseConfig = $this->readDatabaseConfig();
            $this->status('running', 'preparing_remote', 8, 'REMOTE_SYNC_PREPARING_REMOTE');
            RemoteSyncSsh::prepareSnapshot($this->jobId, $this->input, $this->store->root());

            $this->status('running', 'transferring', 20, 'REMOTE_SYNC_TRANSFERRING');
            RemoteSyncSsh::transferSnapshot(
                $this->jobId,
                $this->input,
                $this->store->root(),
                $this->workspace
            );

            $this->status('running', 'validating', 32, 'REMOTE_SYNC_VALIDATING_SNAPSHOT');
            RemoteSyncSnapshotValidator::validate($this->workspace);
            $this->validateFreeSpace();
            $this->validateTemporaryDatabase($this->workspace . '/dcim.sql');

            $this->serviceWasActive = $this->isServiceActive();
            $this->serviceStateKnown = true;
            RemoteSyncMaintenance::activate($this->jobId);
            $this->maintenanceActive = true;

            $this->status('running', 'stopping_service', 46, 'REMOTE_SYNC_STOPPING_SERVICE', [
                'serviceWasActive' => $this->serviceWasActive,
            ]);
            $this->stopService();

            $this->status('running', 'backing_up', 55, 'REMOTE_SYNC_BACKING_UP_LOCAL', [
                'backupPath' => $this->store->publicBackupPath($this->jobId),
            ]);
            $this->backupLocalState();
            $this->localBackupReady = true;

            $this->status('running', 'restoring_database', 70, 'REMOTE_SYNC_RESTORING_DATABASE');
            $this->replaceDatabase($this->workspace . '/dcim.sql');
            $this->databaseChanged = true;

            $this->status('running', 'switching_images', 84, 'REMOTE_SYNC_SWITCHING_IMAGES');
            $this->replaceImages($this->workspace . '/Images.tar.gz');

            $this->status('running', 'starting_service', 94, 'REMOTE_SYNC_RESTORING_SERVICE');
            $this->restoreInitialServiceState();
            RemoteSyncMaintenance::deactivate();
            $this->maintenanceActive = false;

            if ($this->imagesSwapped && is_dir($this->rollbackImagesDirectory)) {
                $this->removeTree($this->rollbackImagesDirectory, dirname($this->rollbackImagesDirectory));
                $this->imagesSwapped = false;
            }
            $this->status('completed', 'completed', 100, 'REMOTE_SYNC_COMPLETED', [
                'backupPath' => $this->store->publicBackupPath($this->jobId),
                'finishedAt' => gmdate('c'),
                'serviceWasActive' => $this->serviceWasActive,
            ]);
        } catch (Throwable $error) {
            $this->handleFailure($error);
        } finally {
            try {
                RemoteSyncSsh::cleanupSnapshot($this->jobId, $this->input, $this->store->root());
            } catch (Throwable $cleanupError) {
                // Remote temporary data expires independently if cleanup is unavailable.
            }
            if (is_dir($this->workspace)) {
                try {
                    $this->removeTree($this->workspace, $this->store->jobDirectory($this->jobId));
                } catch (Throwable $cleanupError) {
                    // Status and rollback artifacts are retained even if staging cleanup fails.
                }
            }
            $this->clearSecrets();
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    private function handleFailure(Throwable $error): void
    {
        $errorCode = $this->normalizeErrorCode($error->getMessage());
        $rollbackErrors = [];
        $this->status('rolling_back', 'rolling_back', 90, $errorCode, [
            'errorCode' => $errorCode,
            'backupPath' => $this->localBackupReady ? $this->store->publicBackupPath($this->jobId) : '',
        ]);

        if ($this->localBackupReady) {
            if ($this->databaseChanged) {
                try {
                    $this->replaceDatabase($this->backupDirectory . '/dcim.sql');
                    $this->databaseChanged = false;
                } catch (Throwable $rollbackError) {
                    $rollbackErrors[] = 'REMOTE_SYNC_DATABASE_ROLLBACK_FAILED';
                }
            }
            if ($this->imagesSwapped) {
                try {
                    $this->restoreImagesFromRollbackDirectory();
                } catch (Throwable $rollbackError) {
                    $rollbackErrors[] = 'REMOTE_SYNC_IMAGES_ROLLBACK_FAILED';
                }
            }
        }

        if ($this->serviceStateKnown) {
            try {
                $this->restoreInitialServiceState();
            } catch (Throwable $rollbackError) {
                $rollbackErrors[] = 'REMOTE_SYNC_SERVICE_RESTORE_FAILED';
            }
        }
        if ($this->maintenanceActive) {
            try {
                RemoteSyncMaintenance::deactivate();
                $this->maintenanceActive = false;
            } catch (Throwable $rollbackError) {
                $rollbackErrors[] = 'REMOTE_SYNC_MAINTENANCE_CLEAR_FAILED';
            }
        }

        $rolledBack = $this->localBackupReady && !$rollbackErrors;
        $this->status(
            $rolledBack ? 'rolled_back' : 'failed',
            $rolledBack ? 'rolled_back' : 'failed',
            100,
            $errorCode,
            [
                'errorCode' => $errorCode,
                'rollbackMessage' => $rollbackErrors ? implode(',', $rollbackErrors) : 'REMOTE_SYNC_ROLLBACK_COMPLETED',
                'backupPath' => $this->localBackupReady ? $this->store->publicBackupPath($this->jobId) : '',
                'finishedAt' => gmdate('c'),
                'serviceWasActive' => $this->serviceWasActive,
            ]
        );
    }

    private function prepareDirectories(): void
    {
        foreach ([$this->workspace, $this->backupDirectory] as $path) {
            if (!is_dir($path) && !@mkdir($path, 0770, true) && !is_dir($path)) {
                throw new RuntimeException('REMOTE_SYNC_DIRECTORY_CREATE_FAILED');
            }
            @chmod($path, 0770);
        }
        if (!is_dir($this->imagesDirectory)) {
            throw new RuntimeException('REMOTE_SYNC_LOCAL_IMAGES_MISSING');
        }
    }

    private function readDatabaseConfig(): array
    {
        $path = $this->appRoot . '/dbconfig.json';
        $raw = is_file($path) ? file_get_contents($path) : false;
        $config = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($config) || strtolower((string)($config['type'] ?? '')) !== 'mysql') {
            throw new RuntimeException('REMOTE_SYNC_LOCAL_DATABASE_CONFIG_INVALID');
        }
        if ((string)($config['name'] ?? '') !== RemoteSyncPolicy::DATABASE_NAME) {
            throw new RuntimeException('REMOTE_SYNC_LOCAL_DATABASE_NAME_INVALID');
        }
        $host = trim((string)($config['host'] ?? '127.0.0.1'));
        $port = (int)($config['port'] ?? 3306);
        $user = trim((string)($config['user'] ?? ''));
        $password = (string)($config['password'] ?? '');
        if ($host === '' || $port < 1 || $port > 65535 || $user === '') {
            throw new RuntimeException('REMOTE_SYNC_LOCAL_DATABASE_CONFIG_INVALID');
        }
        return [
            'host' => $host,
            'port' => $port,
            'user' => $user,
            'password' => $password,
            'name' => RemoteSyncPolicy::DATABASE_NAME,
        ];
    }

    private function validateFreeSpace(): void
    {
        $free = disk_free_space($this->store->root());
        $remoteImages = filesize($this->workspace . '/Images.tar.gz') ?: 0;
        $remoteDatabase = filesize($this->workspace . '/dcim.sql') ?: 0;
        $required = max(2147483648, ((int)$remoteImages + (int)$remoteDatabase) * 4);
        if ($free === false || $free < $required) {
            throw new RuntimeException('REMOTE_SYNC_INSUFFICIENT_DISK_SPACE');
        }
    }

    private function validateTemporaryDatabase(string $dumpPath): void
    {
        $temporaryDatabase = 'dcim_sync_validate_' . substr(hash('sha256', $this->jobId), 0, 12);
        try {
            $this->runMysqlQuery('DROP DATABASE IF EXISTS `' . $temporaryDatabase . '`');
            $this->runMysqlQuery('CREATE DATABASE `' . $temporaryDatabase . '` CHARACTER SET utf8mb4');
            $this->runMysqlImport($temporaryDatabase, $dumpPath, 'REMOTE_SYNC_DATABASE_VALIDATION_IMPORT_FAILED');
            $result = $this->runMysqlQuery(
                "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='" . $temporaryDatabase . "'",
                true
            );
            if ((int)trim($result['stdout']) < 1) {
                throw new RuntimeException('REMOTE_SYNC_DATABASE_VALIDATION_EMPTY');
            }
        } finally {
            try {
                $this->runMysqlQuery('DROP DATABASE IF EXISTS `' . $temporaryDatabase . '`');
            } catch (Throwable $cleanupError) {
                // The next validation run also drops the deterministic temporary database.
            }
        }
    }

    private function backupLocalState(): void
    {
        $dumpPath = $this->backupDirectory . '/dcim.sql';
        $archivePath = $this->backupDirectory . '/Images.tar.gz';
        $this->dumpDatabase($dumpPath);
        $tarResult = RemoteSyncProcess::run([
            '/usr/bin/tar',
            '-C',
            dirname($this->imagesDirectory),
            '-czf',
            $archivePath,
            'Images',
        ], ['timeout' => 1800]);
        $this->requireSuccess($tarResult, 'REMOTE_SYNC_LOCAL_IMAGES_BACKUP_FAILED');
        if (!is_file($dumpPath) || filesize($dumpPath) <= 0 || !is_file($archivePath) || filesize($archivePath) <= 0) {
            throw new RuntimeException('REMOTE_SYNC_LOCAL_BACKUP_INCOMPLETE');
        }
        file_put_contents(
            $this->backupDirectory . '/SHA256SUMS',
            hash_file('sha256', $dumpPath) . "  dcim.sql\n"
            . hash_file('sha256', $archivePath) . "  Images.tar.gz\n",
            LOCK_EX
        );
        file_put_contents(
            $this->backupDirectory . '/metadata.json',
            json_encode([
                'jobId' => $this->jobId,
                'createdAt' => gmdate('c'),
                'databaseName' => RemoteSyncPolicy::DATABASE_NAME,
                'imagesPath' => RemoteSyncPolicy::REMOTE_IMAGES_PATH,
                'serviceWasActive' => $this->serviceWasActive,
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT) . PHP_EOL,
            LOCK_EX
        );
        @chmod($dumpPath, 0660);
        @chmod($archivePath, 0660);
    }

    private function dumpDatabase(string $targetPath): void
    {
        $command = array_merge([
            '/usr/bin/mysqldump',
            '--single-transaction',
            '--quick',
            '--routines',
            '--triggers',
            '--events',
            '--hex-blob',
            '--set-gtid-purged=OFF',
        ], $this->mysqlConnectionArguments(), [RemoteSyncPolicy::DATABASE_NAME]);
        $result = RemoteSyncProcess::run($command, [
            'env' => $this->mysqlEnvironment(),
            'stdoutFile' => $targetPath,
            'timeout' => 1800,
        ]);
        $this->requireSuccess($result, 'REMOTE_SYNC_LOCAL_DATABASE_BACKUP_FAILED');
    }

    private function replaceDatabase(string $dumpPath): void
    {
        if (!is_file($dumpPath) || filesize($dumpPath) <= 0) {
            throw new RuntimeException('REMOTE_SYNC_DATABASE_DUMP_MISSING');
        }
        $this->runMysqlQuery('DROP DATABASE IF EXISTS `' . RemoteSyncPolicy::DATABASE_NAME . '`');
        $this->databaseChanged = true;
        $this->runMysqlQuery('CREATE DATABASE `' . RemoteSyncPolicy::DATABASE_NAME . '` CHARACTER SET utf8mb4');
        $this->runMysqlImport(
            RemoteSyncPolicy::DATABASE_NAME,
            $dumpPath,
            'REMOTE_SYNC_DATABASE_RESTORE_FAILED'
        );
    }

    private function replaceImages(string $archivePath): void
    {
        $extractDirectory = $this->workspace . '/extracted';
        if (!is_dir($extractDirectory) && !@mkdir($extractDirectory, 0770, true) && !is_dir($extractDirectory)) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_EXTRACT_DIRECTORY_FAILED');
        }
        $result = RemoteSyncProcess::run([
            '/usr/bin/tar',
            '--no-same-owner',
            '--no-same-permissions',
            '-xzf',
            $archivePath,
            '-C',
            $extractDirectory,
        ], ['timeout' => 1800]);
        $this->requireSuccess($result, 'REMOTE_SYNC_IMAGES_EXTRACT_FAILED');
        $stagedImages = $extractDirectory . '/Images';
        if (!is_dir($stagedImages)) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_EXTRACT_INCOMPLETE');
        }
        $this->normalizeTreePermissions($stagedImages);
        if (file_exists($this->rollbackImagesDirectory)) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_ROLLBACK_PATH_EXISTS');
        }
        if (!@rename($this->imagesDirectory, $this->rollbackImagesDirectory)) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_STAGE_OLD_FAILED');
        }
        $this->imagesSwapped = true;
        if (!@rename($stagedImages, $this->imagesDirectory)) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_SWITCH_FAILED');
        }
    }

    private function restoreImagesFromRollbackDirectory(): void
    {
        if (!is_dir($this->rollbackImagesDirectory)) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_ROLLBACK_SOURCE_MISSING');
        }
        $failedImages = $this->workspace . '/failed-Images';
        if (is_dir($this->imagesDirectory) && !@rename($this->imagesDirectory, $failedImages)) {
            throw new RuntimeException('REMOTE_SYNC_IMAGES_ROLLBACK_STAGE_FAILED');
        }
        if (!@rename($this->rollbackImagesDirectory, $this->imagesDirectory)) {
            if (is_dir($failedImages)) {
                @rename($failedImages, $this->imagesDirectory);
            }
            throw new RuntimeException('REMOTE_SYNC_IMAGES_ROLLBACK_FAILED');
        }
        $this->imagesSwapped = false;
        if (is_dir($failedImages)) {
            $this->removeTree($failedImages, $this->workspace);
        }
    }

    private function isServiceActive(): bool
    {
        $result = RemoteSyncProcess::run([
            '/usr/bin/sudo',
            '-n',
            '/usr/bin/systemctl',
            'is-active',
            'dcim.service',
        ], ['timeout' => 30]);
        if ($result['exitCode'] === 0) {
            return true;
        }
        if ($result['exitCode'] === 3 && trim($result['stdout']) === 'inactive') {
            return false;
        }
        throw new RuntimeException('REMOTE_SYNC_SERVICE_STATUS_FAILED');
    }

    private function stopService(): void
    {
        $result = RemoteSyncProcess::run([
            '/usr/bin/sudo',
            '-n',
            '/usr/bin/systemctl',
            'stop',
            'dcim.service',
        ], ['timeout' => 120]);
        $this->requireSuccess($result, 'REMOTE_SYNC_SERVICE_STOP_FAILED');
        if ($this->isServiceActive()) {
            throw new RuntimeException('REMOTE_SYNC_SERVICE_STILL_ACTIVE');
        }
    }

    private function restoreInitialServiceState(): void
    {
        $action = $this->serviceWasActive ? 'start' : 'stop';
        $result = RemoteSyncProcess::run([
            '/usr/bin/sudo',
            '-n',
            '/usr/bin/systemctl',
            $action,
            'dcim.service',
        ], ['timeout' => 120]);
        $this->requireSuccess($result, 'REMOTE_SYNC_SERVICE_RESTORE_FAILED');
        if ($this->isServiceActive() !== $this->serviceWasActive) {
            throw new RuntimeException('REMOTE_SYNC_SERVICE_STATE_MISMATCH');
        }
    }

    private function runMysqlQuery(string $query, bool $capture = false): array
    {
        $command = array_merge(['/usr/bin/mysql'], $this->mysqlConnectionArguments(), [
            '--batch',
            '--skip-column-names',
            '-e',
            $query,
        ]);
        $result = RemoteSyncProcess::run($command, [
            'env' => $this->mysqlEnvironment(),
            'timeout' => 300,
        ]);
        $this->requireSuccess($result, 'REMOTE_SYNC_LOCAL_DATABASE_QUERY_FAILED');
        return $capture ? $result : $result;
    }

    private function runMysqlImport(string $database, string $dumpPath, string $errorCode): void
    {
        $command = array_merge(['/usr/bin/mysql'], $this->mysqlConnectionArguments(), [$database]);
        $result = RemoteSyncProcess::run($command, [
            'env' => $this->mysqlEnvironment(),
            'stdinFile' => $dumpPath,
            'timeout' => 1800,
        ]);
        $this->requireSuccess($result, $errorCode);
    }

    private function mysqlConnectionArguments(): array
    {
        return [
            '--host=' . $this->databaseConfig['host'],
            '--port=' . $this->databaseConfig['port'],
            '--user=' . $this->databaseConfig['user'],
            '--protocol=tcp',
            '--default-character-set=utf8mb4',
        ];
    }

    private function mysqlEnvironment(): array
    {
        return [
            'MYSQL_PWD' => $this->databaseConfig['password'],
            'LANG' => 'C',
            'LC_ALL' => 'C',
        ];
    }

    private function normalizeTreePermissions(string $root): void
    {
        @chmod($root, 0775);
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::SELF_FIRST
        );
        foreach ($iterator as $entry) {
            @chmod($entry->getPathname(), $entry->isDir() ? 0775 : 0664);
        }
    }

    private function removeTree(string $path, string $allowedParent): void
    {
        $resolvedParent = realpath($allowedParent);
        $resolvedPath = realpath($path);
        if (!is_string($resolvedParent) || !is_string($resolvedPath)) {
            return;
        }
        $parentPrefix = rtrim(str_replace('\\', '/', $resolvedParent), '/') . '/';
        $normalizedPath = str_replace('\\', '/', $resolvedPath);
        if (strpos($normalizedPath, $parentPrefix) !== 0) {
            throw new RuntimeException('REMOTE_SYNC_CLEANUP_PATH_REJECTED');
        }
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($resolvedPath, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($iterator as $entry) {
            if ($entry->isLink() || $entry->isFile()) {
                @unlink($entry->getPathname());
            } else {
                @rmdir($entry->getPathname());
            }
        }
        if (!@rmdir($resolvedPath) && is_dir($resolvedPath)) {
            throw new RuntimeException('REMOTE_SYNC_CLEANUP_FAILED');
        }
    }

    private function status(string $state, string $phase, int $progress, string $message, array $extra = []): void
    {
        $current = $this->store->readStatus($this->jobId) ?: [
            'jobId' => $this->jobId,
            'startedAt' => gmdate('c'),
            'remoteHost' => $this->input['remoteHost'] ?? '',
        ];
        $this->store->writeStatus($this->jobId, array_merge($current, $extra, [
            'state' => $state,
            'phase' => $phase,
            'progress' => $progress,
            'message' => $message,
        ]));
    }

    private function requireSuccess(array $result, string $errorCode): void
    {
        if ((int)($result['exitCode'] ?? -1) !== 0) {
            throw new RuntimeException($errorCode);
        }
    }

    private function normalizeErrorCode(string $message): string
    {
        $code = trim($message);
        if (preg_match('/^REMOTE_SYNC_[A-Z0-9_:-]{1,160}$/', $code) === 1) {
            return $code;
        }
        return 'REMOTE_SYNC_UNEXPECTED_ERROR';
    }

    private function clearSecrets(): void
    {
        foreach (['sshPassword', 'dbPassword'] as $key) {
            if (isset($this->input[$key]) && is_string($this->input[$key]) && function_exists('sodium_memzero')) {
                sodium_memzero($this->input[$key]);
            }
            $this->input[$key] = '';
        }
        if (is_array($this->databaseConfig)) {
            if (isset($this->databaseConfig['password']) && is_string($this->databaseConfig['password']) && function_exists('sodium_memzero')) {
                sodium_memzero($this->databaseConfig['password']);
            }
            $this->databaseConfig['password'] = '';
        }
    }
}

<?php

final class RemoteSyncProcess
{
    public static function run(array $command, array $options = []): array
    {
        if (!$command || !is_string($command[0]) || $command[0] === '') {
            throw new InvalidArgumentException('REMOTE_SYNC_PROCESS_COMMAND_REQUIRED');
        }

        $stdoutFile = isset($options['stdoutFile']) ? (string)$options['stdoutFile'] : '';
        $stdinFile = isset($options['stdinFile']) ? (string)$options['stdinFile'] : '';
        $descriptors = [
            0 => $stdinFile !== '' ? ['file', $stdinFile, 'r'] : ['pipe', 'r'],
            1 => $stdoutFile !== '' ? ['file', $stdoutFile, 'w'] : ['pipe', 'w'],
            2 => ['pipe', 'w'],
        ];
        $environment = self::buildEnvironment($options['env'] ?? []);
        $cwd = isset($options['cwd']) && is_string($options['cwd']) && $options['cwd'] !== ''
            ? $options['cwd']
            : null;
        $pipes = [];
        $process = proc_open($command, $descriptors, $pipes, $cwd, $environment, [
            'bypass_shell' => true,
            'suppress_errors' => true,
        ]);
        if (!is_resource($process)) {
            throw new RuntimeException('REMOTE_SYNC_PROCESS_START_FAILED');
        }

        if ($stdinFile === '' && isset($pipes[0]) && is_resource($pipes[0])) {
            self::writeAll($pipes[0], (string)($options['stdin'] ?? ''));
            fclose($pipes[0]);
            unset($pipes[0]);
        }
        foreach ([1, 2] as $pipeIndex) {
            if (isset($pipes[$pipeIndex]) && is_resource($pipes[$pipeIndex])) {
                stream_set_blocking($pipes[$pipeIndex], false);
            }
        }

        $stdout = '';
        $stderr = '';
        $timeout = isset($options['timeout']) ? max(1, (int)$options['timeout']) : 300;
        $startedAt = microtime(true);
        $exitCode = -1;
        $timedOut = false;

        while (true) {
            self::drainPipe($pipes[1] ?? null, $stdout);
            self::drainPipe($pipes[2] ?? null, $stderr);
            $status = proc_get_status($process);
            if (!$status['running']) {
                $exitCode = (int)$status['exitcode'];
                break;
            }
            if ((microtime(true) - $startedAt) > $timeout) {
                $timedOut = true;
                proc_terminate($process, 15);
                usleep(300000);
                $status = proc_get_status($process);
                if ($status['running']) {
                    proc_terminate($process, 9);
                }
                break;
            }
            usleep(50000);
        }

        self::drainPipe($pipes[1] ?? null, $stdout);
        self::drainPipe($pipes[2] ?? null, $stderr);
        foreach ($pipes as $pipe) {
            if (is_resource($pipe)) {
                fclose($pipe);
            }
        }
        $closedExitCode = proc_close($process);
        if ($exitCode < 0 && $closedExitCode >= 0) {
            $exitCode = $closedExitCode;
        }
        if ($timedOut) {
            $exitCode = 124;
            $stderr = trim($stderr . PHP_EOL . 'REMOTE_SYNC_PROCESS_TIMEOUT');
        }

        return [
            'exitCode' => $exitCode,
            'stdout' => $stdout,
            'stderr' => $stderr,
            'timedOut' => $timedOut,
        ];
    }

    private static function buildEnvironment($overrides): ?array
    {
        if (!is_array($overrides) || !$overrides) {
            return null;
        }
        $base = getenv();
        if (!is_array($base)) {
            $base = [];
        }
        foreach ($overrides as $key => $value) {
            if (!is_string($key) || $key === '') {
                continue;
            }
            $base[$key] = (string)$value;
        }
        return $base;
    }

    private static function writeAll($stream, string $content): void
    {
        $length = strlen($content);
        $offset = 0;
        while ($offset < $length) {
            $written = fwrite($stream, substr($content, $offset));
            if ($written === false || $written === 0) {
                throw new RuntimeException('REMOTE_SYNC_PROCESS_STDIN_FAILED');
            }
            $offset += $written;
        }
    }

    private static function drainPipe($stream, string &$buffer): void
    {
        if (!is_resource($stream)) {
            return;
        }
        $chunk = stream_get_contents($stream);
        if (is_string($chunk) && $chunk !== '') {
            $buffer .= $chunk;
        }
    }
}

<?php

namespace App\Database;

use Illuminate\Database\Connectors\MySqlConnector;
use PDO;

/**
 * TiDB fixes what a transaction can see when it begins, MariaDB at its first plain
 * read. After waiting for a row lock, a transaction on TiDB could therefore miss what
 * the other one had just saved. READ COMMITTED lets every statement see saved data.
 * MySQL and MariaDB connections are left exactly as they are.
 */
class TiDbAwareMySqlConnector extends MySqlConnector
{
    protected function configureConnection(PDO $connection, array $config)
    {
        if (str_contains((string) $connection->getAttribute(PDO::ATTR_SERVER_VERSION), 'TiDB')) {
            $config['isolation_level'] ??= 'READ COMMITTED';
        }

        parent::configureConnection($connection, $config);
    }
}

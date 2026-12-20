<?php

namespace App\Database;

use Illuminate\Database\Connectors\MySqlConnector;
use PDO;

// TiDB fixes a transaction's snapshot when it begins (MariaDB at its first read), so after
// waiting for a row lock it could miss what the other transaction had just saved.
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

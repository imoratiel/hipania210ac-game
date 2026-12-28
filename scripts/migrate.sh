#!/bin/sh
# migrate.sh — aplica los scripts SQL pendientes de /sql, en orden.
#
# Producción (deploy.yml), dentro del contenedor db:
#   docker compose -f docker-compose.prod.yml exec -T db sh /tmp/migrate.sh
# Local: lo ejecuta solo el servicio "migrate" de docker-compose.yml en cada
# "docker compose up". A mano:
#   docker compose run --rm migrate               # aplica lo pendiente
#   docker compose run --rm migrate --dry-run     # solo lista lo pendiente
#
# Lógica:
#   - Recorre los .sql de $MIGRATE_SQL_DIR (por defecto /docker-entrypoint-initdb.d) en orden.
#   - Un script registrado en schema_migrations no se vuelve a aplicar.
#   - Cada script se aplica con ON_ERROR_STOP: al primer error psql se para, el script
#     no se registra y la migración termina con error (los scripts van en BEGIN/COMMIT,
#     así que un fallo no deja nada a medias).
#
# Variables: POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB (las del contenedor db),
#            MIGRATE_DB_HOST (por defecto localhost), MIGRATE_SQL_DIR.

set -e

DRY_RUN=0
[ "$1" = "--dry-run" ] && DRY_RUN=1

DB_HOST="${MIGRATE_DB_HOST:-localhost}"
SQL_DIR="${MIGRATE_SQL_DIR:-/docker-entrypoint-initdb.d}"
export PGPASSWORD="$POSTGRES_PASSWORD"
PSQL="psql -X -q -h $DB_HOST -p 5432 -U $POSTGRES_USER -d $POSTGRES_DB"

# Wait for the database to accept TCP connections. During its first start-up (initdb)
# Postgres only listens on the local socket, so this also waits for initdb to finish.
tries=0
until pg_isready -q -h "$DB_HOST" -p 5432 -U "$POSTGRES_USER" -d "$POSTGRES_DB"; do
    tries=$((tries + 1))
    if [ "$tries" -ge 60 ]; then
        echo "✗ La base de datos no responde en $DB_HOST:5432"
        exit 1
    fi
    sleep 2
done

# Without the registry every script would look pending and be applied again
has_registry=$($PSQL -tAc "SELECT to_regclass('public.schema_migrations') IS NOT NULL")
if [ "$has_registry" != "t" ]; then
    echo "✗ No existe la tabla schema_migrations: no se puede saber qué scripts están aplicados."
    echo "  Ejecuta antes sql/017_schema_migrations.sql o revisa la base de datos."
    exit 1
fi

if [ "$DRY_RUN" = "1" ]; then
    echo "=== Migraciones pendientes (modo prueba: no se aplica nada) ==="
else
    echo "=== Migraciones pendientes ==="
fi

pending=0
for f in $(ls "$SQL_DIR"/*.sql | sort); do
    name=$(basename "$f")
    exists=$($PSQL -tAc "SELECT 1 FROM schema_migrations WHERE script_name = '$name'")
    [ "$exists" = "1" ] && continue

    pending=$((pending + 1))
    if [ "$DRY_RUN" = "1" ]; then
        echo "  · $name"
        continue
    fi

    echo "  → Aplicando: $name"
    if ! $PSQL -v ON_ERROR_STOP=1 -f "$f"; then
        echo "✗ Error en $name: no se ha registrado. Corrígelo y vuelve a ejecutar la migración."
        exit 1
    fi
    $PSQL -v ON_ERROR_STOP=1 -c \
        "INSERT INTO schema_migrations (script_name) VALUES ('$name') ON CONFLICT DO NOTHING"
    echo "  ✓ $name aplicado"
done

if [ "$pending" = "0" ]; then
    echo "  Nada pendiente: la base de datos está al día."
elif [ "$DRY_RUN" = "1" ]; then
    echo "=== $pending script(s) pendiente(s) ==="
else
    echo "=== $pending script(s) aplicado(s) ==="
fi

"""
Check the database connection defined in config.DB_CONFIG.

Prints the target (host, port, database, user - never the password),
whether it looks local or remote, the server version and a few
read-only counts from h3_map. Performs no writes.

Usage:
    python check_db.py
"""
import sys
import time

import psycopg2

from config import DB_CONFIG

LOCAL_HOSTS = {'localhost', '127.0.0.1', '::1', 'host.docker.internal'}


def main():
    host = DB_CONFIG.get('host', '?')
    port = DB_CONFIG.get('port', 5432)
    dbname = DB_CONFIG.get('dbname') or DB_CONFIG.get('database', '?')
    user = DB_CONFIG.get('user', '?')
    is_local = str(host).lower() in LOCAL_HOSTS

    print("=== Comprobación de conexión a la BBDD ===")
    print(f"Host:     {host}")
    print(f"Puerto:   {port}")
    print(f"Base:     {dbname}")
    print(f"Usuario:  {user}")
    print(f"Destino:  {'LOCAL' if is_local else '*** REMOTO ***'}")
    print()

    start = time.time()
    try:
        conn = psycopg2.connect(**DB_CONFIG, connect_timeout=10)
    except psycopg2.Error as exc:
        print(f"ERROR: no se pudo conectar ({time.time() - start:.1f}s)")
        print(str(exc).strip())
        return 1

    print(f"Conexión OK ({time.time() - start:.2f}s)")
    try:
        conn.set_session(readonly=True)
        with conn.cursor() as cur:
            cur.execute("SELECT version()")
            print(f"Servidor: {cur.fetchone()[0].split(',')[0]}")

            cur.execute("SELECT current_database(), current_user")
            db, usr = cur.fetchone()
            print(f"Sesión:   base={db} usuario={usr}")

            cur.execute("SELECT to_regclass('public.h3_map') IS NOT NULL")
            if not cur.fetchone()[0]:
                print("Aviso: la tabla h3_map no existe en esta base")
                return 0

            cur.execute("SELECT COUNT(*) FROM h3_map")
            print(f"h3_map:   {cur.fetchone()[0]:,} celdas")

            cur.execute("""
                SELECT t.name, COUNT(*)
                FROM h3_map m
                JOIN terrain_types t ON t.terrain_type_id = m.terrain_type_id
                GROUP BY t.name
                ORDER BY COUNT(*) DESC
            """)
            print("Terrenos:")
            for name, count in cur.fetchall():
                print(f"  {name:<22} {count:>8,}")
    except psycopg2.Error as exc:
        print(f"ERROR en consulta: {str(exc).strip()}")
        return 1
    finally:
        conn.close()

    if not is_local:
        print()
        print("ATENCIÓN: config.py apunta a un servidor REMOTO. "
              "El extractor escribiría ahí.")
    return 0


if __name__ == '__main__':
    sys.exit(main())

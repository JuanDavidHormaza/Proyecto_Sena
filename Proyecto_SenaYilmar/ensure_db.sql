-- ==============================================================================
-- WorkLex SENA - Script de Aseguramiento de Base de Datos y Esquema Institucional
-- Base de Datos: sena | Usuario: admin | Contraseña: Admin123* | Esquema: ATENEA
-- ==============================================================================

-- 1. Crear o actualizar usuario admin con SUPERUSER y contraseña oficial
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'admin') THEN
        CREATE ROLE admin WITH SUPERUSER CREATEDB CREATEROLE LOGIN PASSWORD 'Admin123*';
    ELSE
        ALTER USER admin WITH SUPERUSER CREATEDB CREATEROLE PASSWORD 'Admin123*';
    END IF;
END $$;

-- 2. Crear base de datos sena si no existe, asignada a admin
SELECT 'CREATE DATABASE sena OWNER admin'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'sena')\gexec

-- 3. Asignar privilegios globales sobre la base de datos sena
GRANT ALL PRIVILEGES ON DATABASE sena TO admin;
GRANT ALL ON SCHEMA public TO admin;

-- 4. Conectar a la base de datos sena para configurar esquemas y permisos
\c sena

-- 5. Crear y configurar esquema institucional ATENEA
CREATE SCHEMA IF NOT EXISTS "ATENEA";
ALTER SCHEMA "ATENEA" OWNER TO admin;
GRANT ALL ON SCHEMA "ATENEA" TO admin;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA "ATENEA" TO admin;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA "ATENEA" TO admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA "ATENEA" GRANT ALL ON TABLES TO admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA "ATENEA" GRANT ALL ON SEQUENCES TO admin;

-- 6. Configurar esquema worklex (compatibilidad técnica)
CREATE SCHEMA IF NOT EXISTS worklex;
ALTER SCHEMA worklex OWNER TO admin;
GRANT ALL ON SCHEMA worklex TO admin;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA worklex TO admin;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA worklex TO admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA worklex GRANT ALL ON TABLES TO admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA worklex GRANT ALL ON SEQUENCES TO admin;

-- 7. Configurar esquema public
GRANT ALL ON SCHEMA public TO admin;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO admin;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO admin;

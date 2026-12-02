// Genera la siembra de las temporadas desde src/lib/season-content.ts.
// Uso: npx vite-node scripts/gen-temporadas-seed.ts > /tmp/seed.sql                    (bloque 2 de 0048, Temporada 1)
//      npx vite-node scripts/gen-temporadas-seed.ts --0050 > supabase/migrations/0050_temporadas_tecnica.sql
//      npx vite-node scripts/gen-temporadas-seed.ts --0080 > /tmp/t2.sql               (siembra de 0080, Temporada 2)
import { season2SeedSql, seasonSeedSql, seasonTechniqueSql } from "../src/lib/season-content";
process.stdout.write(process.argv.includes("--0050") ? seasonTechniqueSql() : process.argv.includes("--0080") ? season2SeedSql() : seasonSeedSql());

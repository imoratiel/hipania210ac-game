const pool = require('../../db.js');

class TerrainModel {    
    async GetRegion(h3CellsArray) {
        const query = `
            SELECT v.h3_index, v.terrain_type_id, v.terrain_color, v.has_road, v.is_capital,
                   v.player_id, v.player_color, v.location_name, v.settlement_type, v.coord_x, v.coord_y,
                   -- In a comarca of its own owner (a fief kept from another lord's comarca does not count)
                   (pd.id IS NOT NULL) AS in_division
            FROM v_map_display v
            LEFT JOIN territory_details td ON td.h3_index = v.h3_index
            LEFT JOIN political_divisions pd ON pd.id = td.division_id AND pd.player_id = v.player_id
            WHERE v.h3_index = ANY($1::text[])
        `;
        const result = await pool.query(query, [h3CellsArray]);
        return result;
    }    
    async GetTerrainTypes() {
        const result = await pool.query('SELECT terrain_type_id, name, color, sort_order FROM terrain_types WHERE sort_order IS NOT NULL ORDER BY sort_order, terrain_type_id');
        return result;
    }
    async GetBuildingsInBounds(h3CellsArray) {
        const query = `
            SELECT
                fb.h3_index,
                fb.building_id,
                bld.name AS building_name,
                bt.name  AS type_name,
                fb.is_under_construction,
                fb.remaining_construction_turns
            FROM fief_buildings fb
            JOIN buildings bld ON fb.building_id = bld.id
            JOIN building_types bt ON bld.type_id = bt.building_type_id
            WHERE fb.h3_index = ANY($1::text[])
        `;
        const result = await pool.query(query, [h3CellsArray]);
        return result;
    }
    async GetCellDetails(h3_index) {
        const query = `
            SELECT
                m.*,
                t.name AS terrain_type,
                t.color AS terrain_color,
                t.food_output,
                t.wood_output,
                p.display_name AS player_name,
                p.color AS player_color,
                p.capital_h3,
                c.name AS player_culture_name,
                s.name AS settlement_name,
                s.type AS settlement_type,
                td.*,
                m.coord_x,
                m.coord_y,
                fb.building_id            AS fief_building_id,
                fb.is_under_construction  AS fief_building_constructing,
                fb.remaining_construction_turns AS fief_building_turns_left,
                fb.conservation           AS fief_building_conservation,
                bld.name                  AS fief_building_name,
                bld.construction_time_turns AS fief_building_construction_time,
                bt.name                   AS fief_building_type_name,
                (bld.type_id = 1 AND bld.required_building_id IS NOT NULL) AS fief_building_is_fortress,
                upgrade_bld.id            AS upgrade_building_id,
                upgrade_bld.name          AS upgrade_building_name,
                upgrade_bld.gold_cost     AS upgrade_gold_cost,
                upgrade_bld.construction_time_turns AS upgrade_turns,
                pd.name                   AS division_name,
                chr.id                    AS owner_main_character_id
            FROM h3_map m
            LEFT JOIN terrain_types t ON m.terrain_type_id = t.terrain_type_id
            LEFT JOIN players p ON m.player_id = p.player_id
            LEFT JOIN cultures c ON p.culture_id = c.id
            LEFT JOIN characters chr ON chr.player_id = m.player_id
                AND chr.is_main_character = TRUE AND chr.health > 0
            LEFT JOIN settlements s ON m.h3_index = s.h3_index
            LEFT JOIN territory_details td ON m.h3_index = td.h3_index
            LEFT JOIN political_divisions pd ON td.division_id = pd.id
            LEFT JOIN fief_buildings fb ON m.h3_index = fb.h3_index
            LEFT JOIN buildings bld ON fb.building_id = bld.id
            LEFT JOIN building_types bt ON bld.type_id = bt.building_type_id
            LEFT JOIN buildings upgrade_bld ON upgrade_bld.required_building_id = fb.building_id
            WHERE m.h3_index = $1
        `;
        const result = await pool.query(query, [h3_index]);
        return result;
    }

    /**
     * Every bridge on the map: finished ones (terrain type = bridgeTypeId) and
     * bridge works in progress, with any active demolition order.
     * Bridges have no owner; they are few, so the whole set is returned.
     */
    async GetBridgeLayer(bridgeTypeId) {
        const result = await pool.query(
            `SELECT m.h3_index, 'built' AS status,
                    NULL::int AS progress_turns, NULL::int AS total_turns,
                    bd.turns_remaining AS demolition_turns
               FROM h3_map m
               LEFT JOIN bridge_destructions bd ON bd.h3_index = m.h3_index
              WHERE m.terrain_type_id = $1
             UNION ALL
             SELECT ac.h3_index, 'building' AS status,
                    ac.progress_turns, ac.total_turns, NULL::int AS demolition_turns
               FROM active_constructions ac
              WHERE ac.type = 'BRIDGE'`,
            [bridgeTypeId]
        );
        return result.rows;
    }

    /** Terrain type of each given cell (missing cells are simply absent). */
    async GetTerrainTypesOf(h3CellsArray) {
        const result = await pool.query(
            'SELECT h3_index, terrain_type_id FROM h3_map WHERE h3_index = ANY($1::text[])',
            [h3CellsArray]
        );
        return result.rows;
    }
}

module.exports = new TerrainModel();
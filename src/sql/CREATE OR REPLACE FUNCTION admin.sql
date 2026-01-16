CREATE OR REPLACE FUNCTION admin.secure_mv_ln_curb(
        z integer,
        x integer,
        y integer,
        request_username text DEFAULT ''
    ) RETURNS bytea LANGUAGE plpgsql STABLE PARALLEL SAFE AS $$
DECLARE v_layer_id uuid;
v_user_id uuid;
v_policy_geom geometry;
-- union of all spatial_filter for this user (SRID 3424)
v_has_policy boolean;
-- any policy rows at all?
v_allowed_cols text [];
-- union of allowed_columns from policies
v_effective_cols text [];
-- final column list we actually use
v_attr_sql text;
-- ", c.id, c.sri, ..." for SELECT
v_policy_cte_sql text;
-- CTE for policy (with or without geom)
v_policy_where text;
-- spatial WHERE fragment
v_attr_where text;
-- attribute WHERE fragment
v_sql text;
v_mvt bytea;
-- For attribute_filter building
pol_rec record;
rule_rec record;
v_attr_expr text := '';
-- OR-of-AND expression for all policies
v_policy_expr text;
-- AND expression for one policy
v_coltype text;
v_cond text;
-- All non-geom columns in dbo.mv_ln_curb
v_all_cols CONSTANT text [] := ARRAY [
      'id',
      'sri',
      'location',
      'mp_start',
      'lat_start',
      'long_start',
      'mp_end',
      'lat_end',
      'long_end',
      'type',
      'condition',
      'inv_date',
      'inv_crew',
      'photo_id',
      'comments',
      'parent_sri',
      'parent_mp_start',
      'parent_mp_end',
      'updt_user_name',
      'updt_date',
      'created_user_name',
      'created_date',
      'series'
    ];
BEGIN ----------------------------------------------------------------
-- 1. Resolve layer & user
----------------------------------------------------------------
SELECT id INTO v_layer_id
FROM admin.layer
WHERE schema_name = 'dbo'
    AND table_name = 'mv_ln_curb'
LIMIT 1;
IF v_layer_id IS NULL THEN RETURN NULL;
END IF;
SELECT id INTO v_user_id
FROM admin."user"
WHERE username = request_username
LIMIT 1;
IF v_user_id IS NULL THEN RETURN NULL;
END IF;
----------------------------------------------------------------
-- 2. Check if ANY policies exist (user or group) for this layer
----------------------------------------------------------------
SELECT EXISTS (
        SELECT 1
        FROM admin.layer_policy lp
        WHERE lp.layer_id = v_layer_id
            AND lp.access_mode = 'view'
            AND (
                (
                    lp.principal_type = 'user'
                    AND lp.principal_id = v_user_id
                )
                OR (
                    lp.principal_type = 'group'
                    AND lp.principal_id IN (
                        SELECT ug.group_id
                        FROM admin.user_group ug
                        WHERE ug.user_id = v_user_id
                    )
                )
            )
    ) INTO v_has_policy;
IF NOT v_has_policy THEN -- No policies at all -> deny access
RETURN NULL;
END IF;
----------------------------------------------------------------
-- 3. Build union of spatial filters (optional)
----------------------------------------------------------------
SELECT ST_Transform(ST_Union(lp.spatial_filter), 3424) INTO v_policy_geom
FROM admin.layer_policy lp
WHERE lp.layer_id = v_layer_id
    AND lp.access_mode = 'view'
    AND lp.spatial_filter IS NOT NULL
    AND (
        (
            lp.principal_type = 'user'
            AND lp.principal_id = v_user_id
        )
        OR (
            lp.principal_type = 'group'
            AND lp.principal_id IN (
                SELECT ug.group_id
                FROM admin.user_group ug
                WHERE ug.user_id = v_user_id
            )
        )
    );
-- v_policy_geom may be NULL -> no spatial clip
----------------------------------------------------------------
-- 4. Compute effective allowed_columns from policies (optional)
----------------------------------------------------------------
SELECT array_agg(DISTINCT col) AS allowed_cols INTO v_allowed_cols
FROM (
        SELECT unnest(lp.allowed_columns) AS col
        FROM admin.layer_policy lp
        WHERE lp.layer_id = v_layer_id
            AND lp.access_mode = 'view'
            AND lp.allowed_columns IS NOT NULL
            AND (
                (
                    lp.principal_type = 'user'
                    AND lp.principal_id = v_user_id
                )
                OR (
                    lp.principal_type = 'group'
                    AND lp.principal_id IN (
                        SELECT ug.group_id
                        FROM admin.user_group ug
                        WHERE ug.user_id = v_user_id
                    )
                )
            )
    ) s;
----------------------------------------------------------------
-- 5. Decide which columns to actually include
----------------------------------------------------------------
IF v_allowed_cols IS NULL THEN -- No column-level restrictions at all -> all known columns
v_effective_cols := v_all_cols;
ELSE -- Intersect policy columns with known columns; if empty, fall back to all
SELECT COALESCE(array_agg(col), v_all_cols) INTO v_effective_cols
FROM unnest(v_all_cols) AS col
WHERE col = ANY (v_allowed_cols);
END IF;
-- Build ", c.id, c.sri, ..." string
SELECT CASE
        WHEN array_length(v_effective_cols, 1) IS NULL THEN ''
        ELSE ', ' || string_agg('c.' || quote_ident(col), ', ')
    END INTO v_attr_sql
FROM unnest(v_effective_cols) AS col;
----------------------------------------------------------------
-- 6. Build attribute_filter WHERE expression (optional)
--    - Within a policy: rules ANDed
--    - Across policies: ORed
----------------------------------------------------------------
FOR pol_rec IN
SELECT lp.attribute_filter
FROM admin.layer_policy lp
WHERE lp.layer_id = v_layer_id
    AND lp.access_mode = 'view'
    AND lp.attribute_filter IS NOT NULL
    AND (
        (
            lp.principal_type = 'user'
            AND lp.principal_id = v_user_id
        )
        OR (
            lp.principal_type = 'group'
            AND lp.principal_id IN (
                SELECT ug.group_id
                FROM admin.user_group ug
                WHERE ug.user_id = v_user_id
            )
        )
    ) LOOP v_policy_expr := NULL;
-- Each attribute_filter is expected to be a JSONB array of rules
FOR rule_rec IN
SELECT value AS rule
FROM jsonb_array_elements(pol_rec.attribute_filter) AS t(value) LOOP -- Extract rule fields
DECLARE v_field text := rule_rec.rule->>'field';
v_op text := upper(COALESCE(rule_rec.rule->>'op', '='));
v_val text := rule_rec.rule->>'value';
BEGIN IF v_field IS NULL
OR v_field = '' THEN CONTINUE;
END IF;
-- Look up column type
SELECT data_type INTO v_coltype
FROM information_schema.columns
WHERE table_schema = 'dbo'
    AND table_name = 'mv_ln_curb'
    AND column_name = v_field;
IF v_coltype IS NULL THEN CONTINUE;
END IF;
v_cond := NULL;
IF v_coltype IN (
    'integer',
    'bigint',
    'smallint',
    'numeric',
    'double precision',
    'real'
) THEN -- Numeric comparison
IF v_op IN ('=', '==', '!=', '<>', '>', '>=', '<', '<=') THEN v_cond := format('c.%I %s %s', v_field, v_op, v_val);
END IF;
ELSE -- Treat as text; only equality/inequality
IF v_op IN ('=', '==') THEN v_cond := format('c.%I = %L', v_field, v_val);
ELSIF v_op IN ('!=', '<>') THEN v_cond := format('c.%I <> %L', v_field, v_val);
END IF;
END IF;
IF v_cond IS NULL THEN CONTINUE;
END IF;
IF v_policy_expr IS NULL
OR v_policy_expr = '' THEN v_policy_expr := v_cond;
ELSE v_policy_expr := v_policy_expr || ' AND ' || v_cond;
END IF;
END;
END LOOP;
IF v_policy_expr IS NULL
OR v_policy_expr = '' THEN CONTINUE;
END IF;
IF v_attr_expr IS NULL
OR v_attr_expr = '' THEN v_attr_expr := '(' || v_policy_expr || ')';
ELSE v_attr_expr := v_attr_expr || ' OR (' || v_policy_expr || ')';
END IF;
END LOOP;
IF v_attr_expr IS NULL
OR v_attr_expr = '' THEN v_attr_where := '';
ELSE v_attr_where := ' AND (' || v_attr_expr || ')';
END IF;
----------------------------------------------------------------
-- 7. Build policy CTE + spatial WHERE fragment
----------------------------------------------------------------
IF v_policy_geom IS NULL THEN v_policy_cte_sql := 'policy AS (SELECT NULL::geometry AS geom)';
v_policy_where := '';
ELSE v_policy_cte_sql := 'policy AS (SELECT $1::geometry AS geom)';
v_policy_where := 'AND ST_Intersects(c.geom, policy.geom)';
END IF;
----------------------------------------------------------------
-- 8. Build full dynamic SQL for tile + policy + attributes
----------------------------------------------------------------
v_sql := format(
    $fmt$ WITH bounds AS (
        SELECT ST_TileEnvelope(%s, %s, %s) AS geom
    ),
    %s,
    mvtgeom AS (
        SELECT ST_AsMVTGeom(
                ST_Transform(c.geom, 3857),
                bounds.geom,
                4096,
                64,
                true
            ) AS geom %s
        FROM dbo.mv_ln_curb c
            CROSS JOIN bounds
            CROSS JOIN policy
        WHERE ST_Intersects(
                ST_Transform(c.geom, 3857),
                bounds.geom
            ) %s %s
    )
    SELECT ST_AsMVT(mvtgeom, 'default', 4096, 'geom')
    FROM mvtgeom;
$fmt$,
z,
x,
y,
v_policy_cte_sql,
v_attr_sql,
v_policy_where,
v_attr_where
);
----------------------------------------------------------------
-- 9. Execute and return the MVT
----------------------------------------------------------------
IF v_policy_geom IS NULL THEN EXECUTE v_sql INTO v_mvt;
ELSE EXECUTE v_sql USING v_policy_geom INTO v_mvt;
END IF;
RETURN v_mvt;
END;
$$;
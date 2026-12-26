-- Copia estas líneas en el SQL Editor, cambia los valores y ejecútalas.
-- No guardes en Git la versión con tus datos.

-- 1. Clave del ESP32: inventa una larga y ponla igual en secrets.h (CLAVE_DISPOSITIVO).
insert into privado.dispositivos values ('esp32', encode(sha256(convert_to('yanten123456', 'UTF8')), 'hex'))
on conflict (nombre) do update set clave_sha256 = excluded.clave_sha256;

-- 2. Tu usuario: créalo antes en Authentication > Users > Add user.
insert into privado.duenos select id from auth.users where email = 'nyantensantacruz@gmail.com'
on conflict do nothing;

// Copia este archivo como secrets.h y pon tus datos. secrets.h no se sube a Git.
#pragma once

struct RedWiFi { const char* ssid; const char* pass; };

// Se conecta a la primera red disponible
const RedWiFi REDES[] = {
  {"NOMBRE_DE_TU_RED", "CLAVE_DE_TU_RED"},
};

const char* const SUPABASE_URL = "https://TU_PROYECTO.supabase.co";
const char* const SUPABASE_KEY = "TU_ANON_KEY";
const char* const CLAVE_DISPOSITIVO = "LA_MISMA_DE_accesos.sql";

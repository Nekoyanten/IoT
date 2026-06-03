import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://jxsecvwdhgdgiecwrzku.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp4c2VjdndkaGdkZ2llY3dyemt1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQzNjM5ODYsImV4cCI6MjA4OTkzOTk4Nn0.a-rWYDWrwB4XExCU6vKjGE_N6RxhZ5iiS5B5xHCCsF4';  // Project Settings → API → anon public

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
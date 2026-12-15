import { useState } from "react";
import type { FormEvent } from "react";
import { Alert, Button, Input, Label, Spinner, TextField } from "@heroui/react";
import { Link, useNavigate } from "react-router";
import AuthPanel from "../../components/AuthPanel";
import collaboration from "../../assets/collaboracio-yan-krukau.jpg";
import { useAuthStore } from "../../store/useAuthStore";

const Login = () => {
  // Camps controlats: React conserva els valors que introdueix l’usuari.
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Només mostrem errors dels intents fets en aquesta visita, no d’una anterior.
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const status = useAuthStore((state) => state.status);
  const details = useAuthStore((state) => state.details);
  const account = useAuthStore((state) => state.active_account);
  const login = useAuthStore((state) => state.login);
  const navigate = useNavigate();
  const isSubmitting = status === "loading";
  const error = hasSubmitted && status === "error" ? details : "";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    // Gestionem l’enviament amb JavaScript perquè el navegador no recarregui la pàgina.
    event.preventDefault();
    if (isSubmitting) return;
    setHasSubmitted(true);

    // El store crida el servei d’API i retorna el compte amb sessió o null si falla.
    const account = await login({ email, password });
    if (account) {
      navigate("/", { replace: true });
    }
  };

  return (
    <section className="register-theme flex-1 bg-background text-foreground">
      <div className="mx-auto grid min-h-[calc(100svh-65px)] w-[min(1120px,calc(100%-48px))] gap-6 py-6 md:grid-cols-2 md:gap-[clamp(24px,5vw,80px)]">
        <AuthPanel image={collaboration}>
          Vuelve a conectar <span className="block">con tus</span> <span className="block text-warning">proyectos.</span>
        </AuthPanel>
        <div className="w-full min-w-0 max-w-md self-center justify-self-center">
          <header className="mb-6 flex flex-col gap-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-foreground/65">Te damos la bienvenida</p>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Iniciar sesión</h1>
            {!account && (
              <p className="text-sm leading-snug text-foreground/65">Accede con tu correo electrónico y tu contraseña.</p>
            )}
          </header>
          {/* Amb una sessió ja iniciada no tornem a demanar les credencials. */}
          {account ? (
            <div role="status" className="flex flex-col gap-4">
              <Alert status="success">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>Sesión iniciada</Alert.Title>
                  <Alert.Description>
                    Ya has iniciado sesión con el correo {account.email}.
                  </Alert.Description>
                </Alert.Content>
              </Alert>
              <Link to="/" className="font-medium underline underline-offset-4">
                Ir al inicio
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} aria-label="Iniciar sesión" aria-busy={isSubmitting} className="flex flex-col gap-5">
              {/* El navegador valida el camp obligatori i el format bàsic del correu. */}
              <TextField name="email" type="email" isRequired isDisabled={isSubmitting}>
                <Label className="text-sm font-medium text-foreground/90">Correo electrónico</Label>
                <Input
                  className="h-10 rounded-xl border border-foreground/15 bg-background px-4 text-foreground shadow-none placeholder:text-foreground/40 focus:border-warning focus:ring-2 focus:ring-warning/30"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="nombre@ejemplo.com"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </TextField>
              <TextField name="password" type="password" isRequired isDisabled={isSubmitting}>
                <Label className="text-sm font-medium text-foreground/90">Contraseña</Label>
                <Input
                  className="h-10 rounded-xl border border-foreground/15 bg-background px-4 text-foreground shadow-none placeholder:text-foreground/40 focus:border-warning focus:ring-2 focus:ring-warning/30"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </TextField>
              {/* role="alert" anuncia els errors a les tecnologies d’assistència. */}
              {error && (
                <div role="alert">
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Description>{error}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                </div>
              )}
              {/* Desactivem l’enviament i mostrem un indicador mentre esperem la resposta. */}
              <Button
                type="submit"
                variant="primary"
                isDisabled={isSubmitting}
                className="h-10 min-h-10 w-full rounded-xl bg-warning text-sm font-semibold text-warning-foreground"
              >
                {isSubmitting && <Spinner size="sm" color="current" />}
                {isSubmitting ? "Iniciando sesión…" : "Iniciar sesión"}
              </Button>
            </form>
          )}
          {!account && (
            <footer className="mt-6 flex flex-wrap justify-center gap-1 border-t border-foreground/15 pt-4 text-xs">
              <span className="text-foreground/65">¿Aún no tienes una cuenta?</span>
              <Link to="/register" className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-warning">Regístrate</Link>
            </footer>
          )}
        </div>
      </div>
    </section>
  );
};

export default Login;

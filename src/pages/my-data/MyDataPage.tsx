import { useEffect } from "react";
import { Alert, Button, Spinner } from "@heroui/react";
import { useAuthStore } from "../../store/useAuthStore";
import { useProfileStore } from "../../store/useProfileStore";
import { formatPhone } from "./formatPhone";
import ProfileField from "./ProfileField";
import ProfileSection from "./ProfileSection";

// «Mis datos» (US01.10): la secció on s'obre «Mi espacio». Mostra les dades del compte en ús i,
// si en té, les de la seva entitat promotora. Només lectura.
export default function MyDataPage() {
  const accountId = useAuthStore((state) => state.active_account?.id);
  const status = useProfileStore((state) => state.status);
  const details = useProfileStore((state) => state.details);
  const profile = useProfileStore((state) => state.profile);
  const fetchProfile = useProfileStore((state) => state.fetchProfile);
  const reset = useProfileStore((state) => state.reset);

  // Cada entrada (o canvi de compte) torna a llegir les dades; en sortir es descarten.
  useEffect(() => {
    if (accountId === undefined) return;
    void fetchProfile();
    return reset;
  }, [accountId, fetchProfile, reset]);

  const entity = profile?.entity ?? null;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex max-w-3xl flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Mis datos</h1>
          <p className="mt-2 text-muted">Consulta la información de tu cuenta.</p>
        </div>

        {(status === "idle" || status === "loading") && (
          <div role="status" className="flex items-center gap-3 py-12 text-muted">
            <Spinner size="sm" color="current" aria-hidden="true" />
            Cargando tus datos…
          </div>
        )}

        {/* Sense missatge (sessió caducada), SessionManager ja porta al login. */}
        {status === "error" && details && (
          <div role="alert" className="flex flex-col items-start gap-3">
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{details}</Alert.Description>
              </Alert.Content>
            </Alert>
            <Button variant="secondary" onPress={() => void fetchProfile()}>
              Reintentar
            </Button>
          </div>
        )}

        {status === "success" && profile && (
          <>
            <ProfileSection id="personal-data-title" title="Datos personales" icon="user">
              <ProfileField label="Nombre" value={profile.first_name} />
              <ProfileField label="Apellidos" value={profile.last_name} />
              <ProfileField label="Correo electrónico" value={profile.email} />
              <ProfileField label="Teléfono" value={profile.phone && formatPhone(profile.phone)} />
            </ProfileSection>

            {/* Només els comptes amb entitat promotora (US01.10 c4 i c5). L'any i la ubicació
                són opcionals: només surten quan estan informats. */}
            {entity && (
              <ProfileSection id="promoting-entity-title" title="Entidad promotora" icon="organization">
                <ProfileField label="Razón social" value={entity.legal_name} />
                {entity.founding_year !== null && (
                  <ProfileField label="Año de fundación" value={String(entity.founding_year)} />
                )}
                {entity.location && <ProfileField label="Ubicación" value={entity.location} />}
              </ProfileSection>
            )}
          </>
        )}
      </div>
    </div>
  );
}

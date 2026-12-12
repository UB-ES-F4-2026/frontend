import { useEffect } from "react";
import { Navigate } from "react-router";
import { Button, Modal, Spinner } from "@heroui/react";
import { MODERATION_FORBIDDEN, useModerationStore, type ModerationOpportunityDetail } from "../../store/useModerationStore";
import type { RealEstateOpportunityGetResponse } from "../../store/useOpportunityStore";
import { BusinessDetailContent } from "../opportunities/business/BusinessDetail";
import { RealEstateDetailContent } from "../opportunities/real-estate/RealEstateDetail";

interface OpportunityDetailModalProps {
  opportunityId: number;
  onClose: () => void;
}

const isRealEstate = (detail: ModerationOpportunityDetail): detail is RealEstateOpportunityGetResponse =>
  detail.type === "real_estate";

// Detall existent de l'oportunitat en una finestra superposada, només de consulta (US07.2, criteris 4
// i 12): sense tornada, marcador ni «Quiero invertir». Es tanca amb la creu i té desplaçament vertical.
export default function OpportunityDetailModal({ opportunityId, onClose }: OpportunityDetailModalProps) {
  const status = useModerationStore((state) => state.detailStatus);
  const error = useModerationStore((state) => state.detailError);
  const detail = useModerationStore((state) => state.detail);
  const fetchDetail = useModerationStore((state) => state.fetchDetail);
  const closeDetail = useModerationStore((state) => state.closeDetail);

  // Cada obertura torna a llegir la fitxa; en tancar es descarta.
  useEffect(() => {
    void fetchDetail(opportunityId);
    return closeDetail;
  }, [opportunityId, fetchDetail, closeDetail]);

  // El servidor és qui confirma els permisos, també si han canviat amb el diàleg obert.
  if (status === "error" && error === MODERATION_FORBIDDEN) return <Navigate to="/" replace />;

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => { if (!open) onClose(); }}>
      <Modal.Container scroll="inside">
        <Modal.Dialog aria-label="Detalle de la oportunidad" className="sm:max-w-5xl">
          <Modal.CloseTrigger aria-label="Cerrar detalle" />
          <Modal.Body className="max-h-[85vh] overflow-y-auto">
            {(status === "idle" || status === "loading") && (
              <p role="status" className="flex items-center gap-3 py-12 text-muted">
                <Spinner size="sm" color="current" aria-hidden="true" />
                Cargando la oportunidad…
              </p>
            )}

            {status === "error" && error && (
              <div role="alert" className="flex flex-col items-start gap-3 py-8">
                <p className="text-sm text-danger">{error}</p>
                <Button variant="secondary" onPress={() => void fetchDetail(opportunityId)}>
                  Reintentar
                </Button>
              </div>
            )}

            {status === "success" && detail && (
              isRealEstate(detail)
                ? <RealEstateDetailContent opportunity={detail} readOnly />
                : <BusinessDetailContent opportunity={detail} readOnly />
            )}
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

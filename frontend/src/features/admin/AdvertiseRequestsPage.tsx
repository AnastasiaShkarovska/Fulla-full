import { useQuery } from "@tanstack/react-query";
import type { AdminAdvertiseRequest } from "../../api/types";
import styles from "../../shared/cart/shop.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { advertiseTexts } from "../../shared/messages";
import { formatMessageTime } from "../../shared/questions/questionLogic";
import { getAdvertiseRequests } from "./api";

const t = advertiseTexts.admin;

/** One request, without hooks: the sender's text only as text (React escapes it). */
export function AdvertiseRequestCard({
  request,
}: {
  request: AdminAdvertiseRequest;
}) {
  return (
    <li className={styles.panel} style={{ overflowWrap: "anywhere" }}>
      <strong>{request.brandName}</strong>
      <p className={styles.muted}>
        {request.contactName} · {formatMessageTime(request.createdAt)}
      </p>
      <p style={{ margin: 0 }}>
        <a href={`mailto:${encodeURIComponent(request.email)}`}>
          {request.email}
        </a>
        {request.phone && (
          <>
            {" · "}
            <a href={`tel:${request.phone}`}>{request.phone}</a>
          </>
        )}
      </p>
      <p className={styles.muted}>
        {request.formats
          .map((format) => advertiseTexts.formats[format].title)
          .join(" · ")}
      </p>
      <p style={{ margin: 0, whiteSpace: "pre-line" }}>{request.message}</p>
    </li>
  );
}

/** /admin/advertise: «Заявки на рекламу», the newest first. */
export function AdminAdvertisePage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const requests = useQuery({
    queryKey: ["admin-advertise-requests"],
    queryFn: getAdvertiseRequests,
  });
  return (
    <div className={`${styles.page} ${styles.wide}`}>
      <h1 className={styles.title}>{t.title}</h1>
      {requests.isPending && <p role="status">{t.loading}</p>}
      {requests.isError && <p role="alert">{errorMessage(requests.error)}</p>}
      {requests.data?.length === 0 && <p className={styles.muted}>{t.empty}</p>}
      <ul className={styles.list}>
        {requests.data?.map((request) => (
          <AdvertiseRequestCard key={request.id} request={request} />
        ))}
      </ul>
    </div>
  );
}

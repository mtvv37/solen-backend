import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useActionData, useLoaderData, useNavigation, useSubmit } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { useT } from "../i18n";
import { draftToPayload, emptyDraft } from "../lib/experiment-draft";
import { parseExperimentInput } from "../lib/experiment-input";
import { createExperiment } from "../services/experiments.server";
import { estimateInputs } from "../services/insights.server";
import { ExperimentForm } from "../components/ExperimentForm";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const q = new URL(request.url).searchParams;
  return {
    traffic: await estimateInputs(session.shop),
    draft: emptyDraft({
      recipe: q.get("recipe"),
      device: q.get("device"),
      source: q.get("source"),
      visitor: q.get("visitor"),
      observation: q.get("observation")?.slice(0, 600) ?? null,
      pageType: q.get("pageType"),
    }),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, redirect } = await authenticate.admin(request);
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(String((await request.formData()).get("payload") || "{}"));
  } catch {
    return { errors: { variants: "invalid" } };
  }
  const parsed = parseExperimentInput(payload);
  if (!parsed.ok) return { errors: parsed.errors };
  const exp = await createExperiment(session.shop, parsed.value);
  return redirect(`/app/experiments/${exp.id}`);
};

export default function NewExperiment() {
  const { draft, traffic } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const t = useT();
  return (
    <s-page heading={t("form.title.new")}>
      <s-link slot="breadcrumb-actions" href="/app/experiments">
        {t("nav.experiments")}
      </s-link>
      <ExperimentForm
        initial={draft}
        traffic={traffic}
        errors={actionData && "errors" in actionData ? actionData.errors : null}
        busy={navigation.state !== "idle"}
        onSubmit={(d) => submit({ payload: JSON.stringify(draftToPayload(d)) }, { method: "POST" })}
      />
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

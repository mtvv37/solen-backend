import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Solen</h1>
        <p className={styles.text}>See what converts on your Shopify store, test changes on the right visitors, ship what wins.</p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>What converts</strong>. The funnel by device, traffic source and new or returning visitors, and where each segment drops off.
          </li>
          <li>
            <strong>Guarded tests</strong>. Copy, layout and style changes for one segment, with a control group, automatic stops when a version hurts sales, and a kill switch.
          </li>
          <li>
            <strong>Ship what wins</strong>. Winning changes go to every visitor, under your approval or on autopilot, with a holdback that keeps measuring.
          </li>
        </ul>
      </div>
    </div>
  );
}

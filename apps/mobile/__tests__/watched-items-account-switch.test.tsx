import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";

import RootLayout from "../app/_layout";
import { useAuth } from "../features/auth/AuthProvider";
import { useWatchedItems } from "../features/watched-items/WatchedItemsContext";

jest.mock("../lib/supabase", () => ({ supabaseConfigError: null }));
jest.mock("../lib/apiConfig", () => ({
  readWebScraperUrl: () => "https://scraper.example",
}));
jest.mock("../features/auth/AuthProvider", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: jest.fn(),
}));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  useLastNotificationResponse: () => null,
  clearLastNotificationResponse: jest.fn(),
}));
jest.mock("expo-router", () => ({
  Stack: () => <MockWatchedItemsProbe />,
  useRouter: () => ({ replace: jest.fn() }),
  useSegments: () => ["(protected)"],
}));

function MockWatchedItemsProbe() {
  const watchedItems = useWatchedItems()!;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        disabled={watchedItems.isLoading}
        onPress={() =>
          watchedItems.save({
            name: "Widget",
            store: "Store",
            currentPrice: "$15.00",
            targetPrice: "$12.00",
            sourceUrl: "https://store.example/widget",
          })
        }
      >
        <Text>Save Widget</Text>
      </Pressable>
      {watchedItems.isLoading && <Text>Loading watched items</Text>}
      {watchedItems.items.map((item) => (
        <Text key={item.id}>{item.name}</Text>
      ))}
    </>
  );
}

afterEach(() => jest.restoreAllMocks());

it("restores a saved item for its owner after account switches and saves using refreshed tokens", async () => {
  const auth = useAuth as jest.Mock;
  const mockSession = (id: string, accessToken: string) =>
    auth.mockReturnValue({
      authState: {
        status: "authenticated",
        session: { access_token: accessToken, user: { id } },
      },
    });
  let saved: object | undefined;
  const fetcher = jest
    .spyOn(global, "fetch")
    .mockImplementation(async (_, init) => {
      const authorization = (init?.headers as Record<string, string>)
        .Authorization;
      if (init?.method === "POST") {
        expect(authorization).toBe("Bearer refreshed-token");
        saved = {
          ...JSON.parse(String(init.body)),
          id: "widget",
          alertEnabled: true,
        };
        return { ok: true, status: 201, json: async () => saved } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () =>
          saved && authorization !== "Bearer second-token" ? [saved] : [],
      } as Response;
    });

  mockSession("first-account", "first-token");
  const root = await render(<RootLayout />);
  await waitFor(() =>
    expect(root.queryByText("Loading watched items")).toBeNull(),
  );

  mockSession("first-account", "refreshed-token");
  await root.rerender(<RootLayout />);
  await fireEvent.press(root.getByRole("button"));
  expect(await root.findByText("Widget")).toBeTruthy();

  mockSession("second-account", "second-token");
  await root.rerender(<RootLayout />);
  expect(root.queryByText("Widget")).toBeNull();

  mockSession("first-account", "new-login-token");
  await root.rerender(<RootLayout />);
  expect(await root.findByText("Widget")).toBeTruthy();
  expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual([
    "GET",
    "POST",
    "GET",
    "GET",
  ]);
});

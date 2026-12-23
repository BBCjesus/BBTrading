import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { SettingsHome } from "../../src/verticals/finance/pages/SettingsHome";
import { NewspaperDesk } from "../../src/verticals/finance/components/NewspaperDesk";
import "../../src/index.css";
const router=createBrowserRouter([{path:"/news",element:<NewspaperDesk/>},{path:"*",element:<SettingsHome/>}]);
createRoot(document.getElementById("root")!).render(<RouterProvider router={router}/>);

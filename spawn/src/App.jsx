"use client"
import { useEffect } from 'react'
import Navbar from "./components/Navbar"
import Footer from "./components/Footer"
import activities from "./assets/eventsgraphic.png"
import StoreBadges from "./components/StoreBadges"
import { PLATFORM } from "@/lib/utils"
import { ToastContainer } from "@/components/ui/use-toast"

function App() {
  useEffect(() => {
    document.title = "Spawn: Plans with Friends | Spontaneous Hangouts App"
  }, [])

  const herobody = (
    <div className="flex-1 text-left">
      <h1 className="text-6xl font-extrabold text-gray-900">
        Spontaneous plans with <span className="text-spawn-purple">friends.</span>
      </h1>
      <p className="mt-6 text-lg text-gray-700">
        See who&apos;s down and <span className="text-spawn-purple">spawn</span> in. ⭐
      </p>
      <StoreBadges platform={PLATFORM.IOS} className="items-start mt-10" badgeClassName="h-12" />
    </div>
  )

  const herographic = (
    <div className="flex-1">
      <img
        src={activities}
        alt="Activities Graphic"
        className="w-full h-full object-cover rounded-lg"
        style={{ filter: "drop-shadow(0px 35px 25px rgba(134, 147, 255, 0.4))" }}
      />
    </div>
  )

  const bggrad = {
    background: `radial-gradient(circle at 25% 50%, #EFF1FE, #C0C7FF)`,
  }

  return (
    <>
      <div style={bggrad}>
        <Navbar />
        <div className="min-h-screen flex items-center justify-center pb-12">
          <div className="flex flex-col md:flex-row items-center justify-center space-y-20 md:space-y-0 md:space-x-20 p-8 max-w-screen-xl">
            {herobody}
            {herographic}
          </div>
        </div>
        <Footer />
      </div>
      <ToastContainer />
    </>
  )
}

export default App
